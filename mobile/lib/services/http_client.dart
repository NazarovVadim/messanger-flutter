import 'dart:convert';

import 'package:http/http.dart' as http;

import 'token_storage.dart';

class HttpClientWithAuth {
  HttpClientWithAuth({
    required this.apiBaseUrl,
    required this.tokenStorage,
    http.Client? httpClient,
  }) : _httpClient = httpClient ?? http.Client();

  final String apiBaseUrl;
  final TokenStorage tokenStorage;
  final http.Client _httpClient;

  Future<http.Response> _request(
    String method,
    String path, {
    Object? body,
    Map<String, String>? query,
  }) async {
    final token = await tokenStorage.readAccessToken();

    final uri = Uri.parse(apiBaseUrl).replace(
      path: '${Uri.parse(apiBaseUrl).path}$path',
      queryParameters: query,
    );

    final headers = <String, String>{
      'Content-Type': 'application/json',
      if (token != null) 'Authorization': 'Bearer $token',
    };

    final encodedBody = body == null ? null : jsonEncode(body);

    return _httpClient.send(
      uri,
      method: method,
      headers: headers,
      body: encodedBody,
    );
  }

  Future<T> _parseJson<T>(http.Response response, T Function(Object?) mapper) async {
    if (response.body.isEmpty) {
      return mapper(null);
    }
    final decoded = jsonDecode(response.body);
    return mapper(decoded);
  }

  Future<T> getJson<T>(
    String path, {
    Map<String, String>? query,
    required T Function(Object?) mapper,
  }) async {
    final req = await _request('GET', path, query: query);
    final response = await http.Response.fromStream(req);
    return _parseJson<T>(response, mapper);
  }

  Future<T> postJson<T>(
    String path, {
    Object? body,
    required T Function(Object?) mapper,
  }) async {
    final req = await _request('POST', path, body: body);
    final response = await http.Response.fromStream(req);
    return _parseJson<T>(response, mapper);
  }

  Future<Map<String, Object?>> postJsonMap(
    String path, {
    Object? body,
  }) async {
    return postJson<Map<String, Object?>>(
      path,
      body: body,
      mapper: (obj) => (obj as Map).cast<String, Object?>(),
    );
  }
}

