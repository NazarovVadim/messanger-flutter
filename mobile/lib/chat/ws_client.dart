import 'dart:async';
import 'dart:convert';

import 'package:uuid/uuid.dart';
import 'package:web_socket_channel/web_socket_channel.dart';

import '../services/token_storage.dart';

class WsAck {
  WsAck({
    required this.clientMessageId,
    required this.messageId,
    required this.conversationId,
  });

  final String clientMessageId;
  final String messageId;
  final String conversationId;
}

class WsNewMessage {
  WsNewMessage({
    required this.messageId,
    required this.conversationId,
    required this.fromUserId,
    required this.body,
    required this.sentAt,
  });

  final String messageId;
  final String conversationId;
  final String fromUserId;
  final String body;
  final String sentAt;
}

class WsErrorPayload {
  WsErrorPayload({required this.code, required this.message});
  final String code;
  final String message;
}

class WsClient {
  WsClient({
    required this.wsUrl,
    required this.tokenStorage,
  });

  final String wsUrl; // e.g. ws://10.0.2.2:8080/ws
  final TokenStorage tokenStorage;

  final _uuid = const Uuid();

  WebSocketChannel? _channel;
  StreamSubscription? _sub;

  Completer<void> _readyCompleter = Completer<void>();
  final _pendingAcks = <String, Completer<WsAck>>{};

  final _newMessagesController = StreamController<WsNewMessage>.broadcast();
  Stream<WsNewMessage> get newMessages => _newMessagesController.stream;

  String? userId;

  final _reconnectedController = StreamController<void>.broadcast();
  Stream<void> get reconnected => _reconnectedController.stream;

  bool _manualDisconnect = false;
  int _reconnectAttempts = 0;
  bool _reconnectInProgress = false;

  Future<void> connect() async {
    if (_channel != null) {
      // Уже подключены: ждём ready, если он ещё не пришёл.
      if (_readyCompleter.isCompleted) return;
      await _readyCompleter.future;
      return;
    }

    _manualDisconnect = false;
    _readyCompleter = Completer<void>();
    _pendingAcks.clear();
    userId = null;

    final token = await tokenStorage.readAccessToken();
    if (token == null) {
      throw StateError('No access token. Login first.');
    }

    _channel = WebSocketChannel.connect(Uri.parse(wsUrl));

    _sub = _channel!.stream.listen(
      (raw) => _handleRaw(raw),
      onError: (e) {
        if (_manualDisconnect) return;
        _channel = null;
        _sub = null;
        if (!_readyCompleter.isCompleted) _readyCompleter.completeError(e);

        // Schedule reconnect (best-effort)
        _scheduleReconnect();
      },
      onDone: () {
        if (_manualDisconnect) return;
        _channel = null;
        _sub = null;
        userId = null;
        if (!_readyCompleter.isCompleted) {
          _readyCompleter.completeError(StateError('WS disconnected'));
        }
        _scheduleReconnect();
      },
    );

    // authenticate as first step
    _channel!.sink.add(
      jsonEncode({
        'type': 'auth.authenticate',
        'payload': {'token': token},
      }),
    );

    await _readyCompleter.future;
  }

  Future<void> _handleRaw(dynamic raw) async {
    final text = raw.toString();
    Map<String, dynamic> msg;
    try {
      msg = jsonDecode(text) as Map<String, dynamic>;
    } catch (_) {
      return;
    }

    final type = msg['type'] as String?;
    final payload = msg['payload'] as Map<String, dynamic>? ?? const {};
    final requestId = msg['requestId'] as String?;

    if (type == 'ws.ready') {
      userId = payload['userId']?.toString();
      if (!_readyCompleter.isCompleted) _readyCompleter.complete();
      if (_reconnectInProgress) {
        _reconnectInProgress = false;
        _reconnectAttempts = 0;
        _reconnectedController.add(null);
      }
      return;
    }

    if (type == 'chat.message.new') {
      final m = WsNewMessage(
        messageId: payload['messageId'] as String,
        conversationId: payload['conversationId'] as String,
        fromUserId: payload['fromUserId'] as String,
        body: payload['body'] as String,
        sentAt: payload['sentAt'] as String,
      );
      _newMessagesController.add(m);
      return;
    }

    if (type == 'chat.message.ack') {
      // We use requestId/clientMessageId as the correlation key
      final corrId = (requestId ?? payload['clientMessageId']) as String?;
      if (corrId == null) return;

      final completer = _pendingAcks.remove(corrId);
      if (completer == null) return;

      completer.complete(
        WsAck(
          clientMessageId: payload['clientMessageId'] as String,
          messageId: payload['messageId'] as String,
          conversationId: payload['conversationId'] as String,
        ),
      );
      return;
    }

    if (type == 'ws.error') {
      final err = WsErrorPayload(
        code: payload['code']?.toString() ?? 'UNKNOWN',
        message: payload['message']?.toString() ?? 'Unknown WS error',
      );
      // If we can correlate, fail that request; otherwise just ignore for MVP.
      if (requestId != null) {
        final completer = _pendingAcks.remove(requestId);
        completer?.completeError(StateError('${err.code}: ${err.message}'));
      }
      return;
    }
  }

  Future<WsAck> sendMessage({
    required String toUserId,
    required String body,
  }) async {
    final token = await tokenStorage.readAccessToken();
    if (token == null) throw StateError('No access token. Login first.');
    if (_channel == null) throw StateError('WS is not connected.');

    final clientMessageId = _uuid.v4();
    final requestId = clientMessageId;

    final completer = Completer<WsAck>();
    _pendingAcks[requestId] = completer;

    _channel!.sink.add(
      jsonEncode({
        'type': 'chat.message.send',
        'requestId': requestId,
        'payload': {
          'toUserId': toUserId,
          'clientMessageId': clientMessageId,
          'body': body,
          // sentAt optional
        },
      }),
    );

    return completer.future;
  }

  Future<void> disconnect() async {
    _manualDisconnect = true;
    await _sub?.cancel();
    await _channel?.sink.close();
    _channel = null;
    _sub = null;
  }

  void _scheduleReconnect() {
    if (_manualDisconnect) return;
    if (_reconnectAttempts >= 5) return;

    _reconnectAttempts += 1;

    // 1s, 2s, 4s, 8s, 16s (cap handled by Timer itself)
    final delayMs = (1000 * (1 << (_reconnectAttempts - 1))).clamp(1000, 16000);

    // Run in background via Timer
    Future<void>.delayed(Duration(milliseconds: delayMs)).then((_) async {
      if (_manualDisconnect) return;

      // Mark as reconnect, so UI can refresh history.
      _reconnectInProgress = true;
      try {
        await connect();
      } catch (_) {
        // If reconnect fails, try again later.
        _scheduleReconnect();
      }
    });
  }
}

