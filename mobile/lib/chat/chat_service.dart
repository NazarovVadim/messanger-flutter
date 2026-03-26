import '../services/http_client.dart';
import '../services/token_storage.dart';

import 'ws_client.dart';

class ChatMessage {
  ChatMessage({
    required this.messageId,
    required this.conversationId,
    required this.senderUserId,
    required this.body,
    required this.kind,
    required this.sentAt,
    required this.createdAt,
  });

  final String messageId;
  final String conversationId;
  final String senderUserId;
  final String body;
  final String kind;
  final String sentAt;
  final String createdAt;
}

class ChatService {
  ChatService({
    required this.apiClient,
    required this.wsClient,
  });

  final HttpClientWithAuth apiClient;
  final WsClient wsClient;

  Stream<WsNewMessage> get newMessages => wsClient.newMessages;

  Future<String> withUser({required String toUserId}) async {
    final res = await apiClient.postJsonMap(
      '/api/chats/with-user',
      body: {'toUserId': toUserId},
    );
    return (res['conversationId'] as String);
  }

  Future<List<ChatMessage>> loadMessages({
    required String conversationId,
    int limit = 50,
    DateTime? before,
  }) async {
    final query = <String, String>{
      'limit': limit.toString(),
      if (before != null) 'before': before.toIso8601String(),
    };

    final data = await apiClient.getJson(
      '/api/chats/$conversationId/messages',
      query: query,
      mapper: (obj) => (obj as Map).cast<String, dynamic>(),
    );

    final list = (data['messages'] as List).cast<Map<String, dynamic>>();
    return list
        .map(
          (m) => ChatMessage(
            messageId: m['messageId'] as String,
            conversationId: m['conversationId'] as String,
            senderUserId: (m['senderUserId'] ?? '') as String,
            body: m['body'] as String,
            kind: (m['kind'] ?? 'text') as String,
            sentAt: (m['sentAt'] ?? '').toString(),
            createdAt: (m['createdAt'] ?? '').toString(),
          ),
        )
        .toList();
  }

  Future<WsAck> sendMessage({
    required String toUserId,
    required String body,
  }) {
    return wsClient.sendMessage(
      toUserId: toUserId,
      body: body,
    );
  }
}

