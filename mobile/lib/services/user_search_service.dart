import 'http_client.dart';

import 'token_storage.dart';

class UserSummary {
  UserSummary({required this.id, required this.email});
  final String id;
  final String email;
}

class UserSearchService {
  UserSearchService({
    required this.apiClient,
    required this.tokenStorage,
  });

  final HttpClientWithAuth apiClient;
  final TokenStorage tokenStorage;

  Future<UserSummary> searchByEmail({required String email}) async {
    final data = await apiClient.getJson<Map<String, Object?>>(
      '/api/users/search',
      query: {'email': email},
      mapper: (obj) => (obj as Map).cast<String, Object?>(),
    );

    final user = data['user'] as Map<String, Object?>;
    return UserSummary(id: user['id'] as String, email: user['email'] as String);
  }
}

