/// Backend Configuration
/// Update these values with your actual Supabase credentials
class BackendConfig {
  // Supabase Configuration
  static const String supabaseUrl =
      'https://ljuiiodhdstiotthwxtn.supabase.co';
  static const String supabaseAnonKey =
      'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImxqdWlpb2RoZHN0aW90dGh3eHRuIiwicm9sZSI6ImFub24iLCJpYXQiOjE3NzYyMjg3NzEsImV4cCI6MjA5MTgwNDc3MX0.PD6M-sDwfbRum_RtzBgUsPoEc5WLFMLWYstSDncdR7w';

  // Backend Server Configuration
  // ⚠️ Update this IP if your machine's local IP changes (run `ipconfig` to check)
  static const String apiBaseUrl =
      'http://192.168.1.4:3001/api';

  // Platform-specific configurations
  static String getApiUrl({String path = ''}) {
    return '$apiBaseUrl$path';
  }

  static bool isDevelopment = true;
}
