import 'package:flutter/material.dart';

import 'chat/chat_service.dart';
import 'chat/ws_client.dart';
import 'config/app_config.dart';
import 'services/auth/auth_service.dart';
import 'services/http_client.dart';
import 'services/token_storage.dart';
import 'services/user_search_service.dart';
import 'ui/login_page.dart';
import 'ui/register_page.dart';
import 'ui/search_page.dart';

class App extends StatefulWidget {
  const App({super.key});

  @override
  State<App> createState() => _AppState();
}

class _AppState extends State<App> {
  late final TokenStorage tokenStorage;
  late final HttpClientWithAuth apiClient;
  late final WsClient wsClient;
  late final AuthService authService;
  late final UserSearchService userSearchService;
  late final ChatService chatService;

  bool _loading = true;
  String? _token;

  @override
  void initState() {
    super.initState();
    tokenStorage = TokenStorage();
    apiClient = HttpClientWithAuth(
      apiBaseUrl: AppConfig.apiBaseUrl,
      tokenStorage: tokenStorage,
    );
    wsClient = WsClient(
      wsUrl: AppConfig.wsBaseUrl,
      tokenStorage: tokenStorage,
    );
    authService = AuthService(apiClient: apiClient, tokenStorage: tokenStorage);
    userSearchService = UserSearchService(apiClient: apiClient, tokenStorage: tokenStorage);
    chatService = ChatService(apiClient: apiClient, wsClient: wsClient);

    _refreshToken();
  }

  Future<void> _refreshToken() async {
    final token = await tokenStorage.readAccessToken();
    if (!mounted) return;
    setState(() {
      _token = token;
      _loading = false;
    });
  }

  Future<void> _logout() async {
    await wsClient.disconnect();
    await authService.logout();
    await _refreshToken();
  }

  @override
  Widget build(BuildContext context) {
    return MaterialApp(
      title: 'Video Messenger',
      theme: ThemeData(
        colorScheme: ColorScheme.fromSeed(seedColor: Colors.blue),
        useMaterial3: true,
      ),
      routes: {
        '/register': (_) => RegisterPage(
              authService: authService,
              onRegistered: _refreshToken,
            ),
      },
      home: Builder(
        builder: (_) {
          if (_loading) {
            return const Scaffold(
              body: Center(child: CircularProgressIndicator()),
            );
          }

          if (_token == null) {
            return LoginPage(
              authService: authService,
              onLoggedIn: _refreshToken,
            );
          }

          return SearchPage(
            userSearchService: userSearchService,
            chatService: chatService,
            wsClient: wsClient,
            onLogout: _logout,
          );
        },
      ),
    );
  }
}

