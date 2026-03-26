import 'package:flutter/material.dart';

import '../chat/chat_service.dart';
import 'chat_page.dart';
import '../services/user_search_service.dart';

class SearchPage extends StatefulWidget {
  const SearchPage({
    super.key,
    required this.userSearchService,
    required this.chatService,
    required this.wsClient,
    required this.onLogout,
  });

  final UserSearchService userSearchService;
  final ChatService chatService;
  final WsClient wsClient;
  final VoidCallback onLogout;

  @override
  State<SearchPage> createState() => _SearchPageState();
}

class _SearchPageState extends State<SearchPage> {
  final _emailController = TextEditingController();
  bool _loading = false;
  String? _error;
  UserSummary? _found;

  @override
  void dispose() {
    _emailController.dispose();
    super.dispose();
  }

  Future<void> _search() async {
    setState(() {
      _loading = true;
      _error = null;
      _found = null;
    });
    try {
      final email = _emailController.text.trim();
      final user = await widget.userSearchService.searchByEmail(email: email);
      setState(() => _found = user);
    } catch (e) {
      setState(() => _error = e.toString());
    } finally {
      setState(() => _loading = false);
    }
  }

  Future<void> _openChat() async {
    if (_found == null) return;

    setState(() => _loading = true);
    try {
      final conversationId = await widget.chatService.withUser(toUserId: _found!.id);

      await widget.wsClient.connect();

      if (!mounted) return;

      Navigator.of(context).push(
        MaterialPageRoute(
          builder: (_) => ChatPage(
            conversationId: conversationId,
            otherUserId: _found!.id,
            chatService: widget.chatService,
            wsClient: widget.wsClient,
          ),
        ),
      );
    } finally {
      setState(() => _loading = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(
        title: const Text('Find user'),
        actions: [
          IconButton(
            onPressed: widget.onLogout,
            icon: const Icon(Icons.logout),
          )
        ],
      ),
      body: Center(
        child: SingleChildScrollView(
          padding: const EdgeInsets.all(16),
          child: Column(
            children: [
              TextField(
                controller: _emailController,
                decoration: const InputDecoration(labelText: 'Email to search'),
              ),
              const SizedBox(height: 12),
              SizedBox(
                width: double.infinity,
                child: ElevatedButton(
                  onPressed: _loading ? null : _search,
                  child: _loading ? const CircularProgressIndicator() : const Text('Search'),
                ),
              ),
              if (_error != null) ...[
                const SizedBox(height: 12),
                Text(_error!, style: const TextStyle(color: Colors.red)),
              ],
              if (_found != null) ...[
                const SizedBox(height: 16),
                Card(
                  child: ListTile(
                    title: Text(_found!.email),
                    subtitle: Text(_found!.id),
                    trailing: IconButton(
                      onPressed: _openChat,
                      icon: const Icon(Icons.chat),
                    ),
                  ),
                ),
              ],
            ],
          ),
        ),
      ),
    );
  }
}

