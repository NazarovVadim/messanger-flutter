import '../../services/http_client.dart';
import '../../services/token_storage.dart';

class AuthUser {
  AuthUser({required this.id, required this.email});
  final String id;
  final String email;
}

class AuthService {
  AuthService({
    required this.apiClient,
    required this.tokenStorage,
  });

  final HttpClientWithAuth apiClient;
  final TokenStorage tokenStorage;

  Future<AuthUser> register({required String email, required String password}) async {
    final res = await apiClient.postJson<Map<String, Object?>>(
      '/api/auth/register',
      body: {'email': email, 'password': password},
      mapper: (obj) => (obj as Map).cast<String, Object?>(),
    );

    final accessToken = res['accessToken'] as String;
    await tokenStorage.writeAccessToken(accessToken);

    final user = res['user'] as Map<String, Object?>;
    return AuthUser(
      id: user['id'] as String,
      email: user['email'] as String,
    );
  }

  Future<AuthUser> login({required String email, required String password}) async {
    final res = await apiClient.postJson<Map<String, Object?>>(
      '/api/auth/login',
      body: {'email': email, 'password': password},
      mapper: (obj) => (obj as Map).cast<String, Object?>(),
    );

    final accessToken = res['accessToken'] as String;
    await tokenStorage.writeAccessToken(accessToken);

    final user = res['user'] as Map<String, Object?>;
    return AuthUser(
      id: user['id'] as String,
      email: user['email'] as String,
    );
  }

  Future<AuthUser> me() async {
    final data = await apiClient.getJson<Map<String, Object?>>(
      '/api/users/me',
      mapper: (obj) => (obj as Map).cast<String, Object?>(),
    );

    final user = data['user'] as Map<String, Object?>;
    return AuthUser(
      id: user['id'] as String,
      email: user['email'] as String,
    );
  }

  Future<void> logout() => tokenStorage.clear();
}

