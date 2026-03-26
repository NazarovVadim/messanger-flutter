import 'dart:async';

import 'package:flutter/material.dart';

import '../chat/chat_service.dart';
import '../chat/ws_client.dart';

class ChatPage extends StatefulWidget {
  const ChatPage({
    super.key,
    required this.conversationId,
    required this.otherUserId,
    required this.chatService,
    required this.wsClient,
  });

  final String conversationId;
  final String otherUserId;
  final ChatService chatService;
  final WsClient wsClient;

  @override
  State<ChatPage> createState() => _ChatPageState();
}

class _ChatPageState extends State<ChatPage> {
  final _messageController = TextEditingController();

  bool _loading = true;
  String? _error;
  List<ChatMessage> _messages = [];

  StreamSubscription<WsNewMessage>? _wsSub;
  StreamSubscription<void>? _reconnectedSub;

  @override
  void initState() {
    super.initState();
    _init();
    _reconnectedSub = widget.wsClient.reconnected.listen((_) async {
      try {
        final history = await widget.chatService.loadMessages(
          conversationId: widget.conversationId,
          limit: 20,
        );
        if (!mounted) return;
        setState(() => _messages = history);
      } catch (_) {
        // Ignore reconnect history failures for MVP
      }
    });
  }

  Future<void> _init() async {
    try {
      setState(() {
        _loading = true;
        _error = null;
      });

      await widget.wsClient.connect();

      final history = await widget.chatService.loadMessages(
        conversationId: widget.conversationId,
        limit: 50,
      );

      if (!mounted) return;
      setState(() {
        _messages = history;
        _loading = false;
      });

      _wsSub = widget.chatService.newMessages.listen((evt) {
        if (evt.conversationId != widget.conversationId) return;
        if (_messages.any((m) => m.messageId == evt.messageId)) return;

        setState(() {
          _messages = [
            ..._messages,
            ChatMessage(
              messageId: evt.messageId,
              conversationId: evt.conversationId,
              senderUserId: evt.fromUserId,
              body: evt.body,
              kind: 'text',
              sentAt: evt.sentAt,
              createdAt: evt.sentAt,
            ),
          ];
        });
      });
    } catch (e) {
      if (!mounted) return;
      setState(() {
        _error = e.toString();
        _loading = false;
      });
    }
  }

  @override
  void dispose() {
    _wsSub?.cancel();
    _reconnectedSub?.cancel();
    _messageController.dispose();
    super.dispose();
  }

  Future<void> _send() async {
    final text = _messageController.text.trim();
    if (text.isEmpty) return;

    _messageController.clear();
    final now = DateTime.now();

    try {
      final ack = await widget.chatService.sendMessage(
        toUserId: widget.otherUserId,
        body: text,
      );

      final meId = widget.wsClient.userId ?? '';

      // Backend не отправляет `chat.message.new` отправителю, поэтому добавляем локально.
      if (!_messages.any((m) => m.messageId == ack.messageId)) {
        setState(() {
          _messages = [
            ..._messages,
            ChatMessage(
              messageId: ack.messageId,
              conversationId: ack.conversationId,
              senderUserId: meId,
              body: text,
              kind: 'text',
              sentAt: now.toIso8601String(),
              createdAt: now.toIso8601String(),
            ),
          ];
        });
      }
    } catch (e) {
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(content: Text('Failed to send: $e')),
      );
    }
  }

  Widget _bubble(ChatMessage m) {
    final isMe = m.senderUserId == (widget.wsClient.userId ?? '');
    return Align(
      alignment: isMe ? Alignment.centerRight : Alignment.centerLeft,
      child: Container(
        margin: const EdgeInsets.symmetric(vertical: 4, horizontal: 8),
        padding: const EdgeInsets.symmetric(vertical: 10, horizontal: 12),
        constraints: const BoxConstraints(maxWidth: 320),
        decoration: BoxDecoration(
          color: isMe ? Colors.blue : Colors.grey.shade300,
          borderRadius: BorderRadius.circular(16),
        ),
        child: Column(
          crossAxisAlignment:
              isMe ? CrossAxisAlignment.end : CrossAxisAlignment.start,
          children: [
            Text(
              m.body,
              style: TextStyle(color: isMe ? Colors.white : Colors.black87),
            ),
          ],
        ),
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    final title = 'Chat';
    return Scaffold(
      appBar: AppBar(title: Text(title)),
      body: Column(
        children: [
          Expanded(
            child: _loading
                ? const Center(child: CircularProgressIndicator())
                : _error != null
                    ? Center(child: Text(_error!))
                    : ListView.builder(
                        padding: const EdgeInsets.symmetric(vertical: 8),
                        itemCount: _messages.length,
                        itemBuilder: (context, idx) => _bubble(_messages[idx]),
                      ),
          ),
          SafeArea(
            child: Padding(
              padding: const EdgeInsets.all(8),
              child: Row(
                children: [
                  Expanded(
                    child: TextField(
                      controller: _messageController,
                      decoration: const InputDecoration(
                        hintText: 'Type a message',
                        border: OutlineInputBorder(),
                      ),
                      minLines: 1,
                      maxLines: 5,
                    ),
                  ),
                  const SizedBox(width: 8),
                  IconButton(
                    onPressed: _send,
                    icon: const Icon(Icons.send),
                  ),
                ],
              ),
            ),
          ),
        ],
      ),
    );
  }
}

