import 'package:flutter/material.dart';
import 'package:lucide_icons/lucide_icons.dart';
import '../../services/feedback_service.dart';

class FeedbackInsightsScreen extends StatefulWidget {
  const FeedbackInsightsScreen({super.key});

  @override
  State<FeedbackInsightsScreen> createState() => _FeedbackInsightsScreenState();
}

class _FeedbackInsightsScreenState extends State<FeedbackInsightsScreen> {
  final FeedbackService _service = FeedbackService();
  Map<String, dynamic> _insights = {};
  bool _isLoading = true;

  @override
  void initState() {
    super.initState();
    _loadInsights();
  }

  Future<void> _loadInsights() async {
    setState(() => _isLoading = true);
    final result = await _service.getShopInsights();
    if (mounted) {
      setState(() {
        _isLoading = false;
        if (result['status'] == 'success') {
          _insights = result['data'];
        }
      });
    }
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      backgroundColor: const Color(0xFFF8FAFC),
      appBar: AppBar(
        title: const Text('Categorical Insights', style: TextStyle(fontWeight: FontWeight.bold)),
        backgroundColor: Colors.white,
        elevation: 0,
        actions: [
          IconButton(onPressed: _loadInsights, icon: const Icon(LucideIcons.refreshCw, size: 20)),
        ],
      ),
      body: _isLoading
          ? const Center(child: CircularProgressIndicator(color: Color(0xFF0D9488)))
          : _insights.isEmpty
              ? _buildEmptyState()
              : SingleChildScrollView(
                  padding: const EdgeInsets.all(16),
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      _buildRecommendationCard(),
                      const SizedBox(height: 24),
                      _buildKeywordsSection(),
                      const SizedBox(height: 24),
                      _buildEmojiSentimentCard(),
                      const SizedBox(height: 24),
                      _buildSentimentCard(),
                      const SizedBox(height: 24),
                      _buildLatestReviewsSection(),
                    ],
                  ),
                ),
    );
  }

  Widget _buildRecommendationCard() {
    final complaints = _insights['complaint_themes'] as Map? ?? {};
    if (complaints.isEmpty) return const SizedBox.shrink();

    // Find top complaint category
    String topCategory = '';
    int maxCount = 0;
    complaints.forEach((key, value) {
      if (value > maxCount && key != 'Other') {
        maxCount = value;
        topCategory = key;
      }
    });

    if (topCategory.isEmpty) return const SizedBox.shrink();

    // Map internal categories to user-friendly names
    final displayNames = {
      'Staff Behavior': 'Staff & Hospitality',
      'Service Quality': 'Service Performance',
      'Service Speed': 'Service Speed',
      'Payment': 'Payment & Pricing',
      'Shop Facility': 'Shop Facility',
      'Place Ambiance': 'Place Ambiance',
    };

    final friendlyName = displayNames[topCategory] ?? topCategory;

    return Container(
      width: double.infinity,
      padding: const EdgeInsets.all(24),
      decoration: BoxDecoration(
        gradient: const LinearGradient(
          colors: [Color(0xFF0D9488), Color(0xFF0F766E)],
          begin: Alignment.topLeft,
          end: Alignment.bottomRight,
        ),
        borderRadius: BorderRadius.circular(28),
        boxShadow: [
          BoxShadow(
            color: const Color(0xFF0D9488).withOpacity(0.3),
            blurRadius: 20,
            offset: const Offset(0, 10),
          ),
        ],
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          const Row(
            children: [
              Icon(LucideIcons.lightbulb, color: Colors.white, size: 20),
              SizedBox(width: 10),
              Text('Smart Recommendation', 
                style: TextStyle(color: Colors.white, fontWeight: FontWeight.bold, fontSize: 16)),
            ],
          ),
          const SizedBox(height: 16),
          Text(
            'Based on current feedback, focus on improving your $friendlyName.',
            style: const TextStyle(color: Colors.white, fontSize: 18, fontWeight: FontWeight.w600, height: 1.4),
          ),
          const SizedBox(height: 8),
          Text(
            'Customers are highlighting specific issues in this department that need your attention.',
            style: TextStyle(color: Colors.white.withOpacity(0.8), fontSize: 13),
          ),
        ],
      ),
    );
  }

  Widget _buildEmojiSentimentCard() {
    final summary = _insights['emoji_summary'] ?? {};
    final total = _insights['total_feedbacks'] ?? 0;

    final List<Map<String, dynamic>> emojiConfig = [
      {'emoji': '😡', 'label': 'Very Poor', 'color': Colors.red},
      {'emoji': '🙁', 'label': 'Poor', 'color': Colors.orange},
      {'emoji': '😐', 'label': 'Neutral', 'color': Colors.amber},
      {'emoji': '🙂', 'label': 'Good', 'color': Colors.lightGreen},
      {'emoji': '🤩', 'label': 'Excellent', 'color': const Color(0xFF0D9488)},
    ];

    return Container(
      padding: const EdgeInsets.all(20),
      decoration: BoxDecoration(
        color: Colors.white,
        borderRadius: BorderRadius.circular(24),
        border: Border.all(color: const Color(0xFFE2E8F0)),
        boxShadow: [
          BoxShadow(
            color: Colors.black.withOpacity(0.02),
            blurRadius: 10,
            offset: const Offset(0, 4),
          ),
        ],
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Row(
            mainAxisAlignment: MainAxisAlignment.spaceBetween,
            children: [
              const Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text('Service Experience', 
                    style: TextStyle(fontWeight: FontWeight.bold, fontSize: 18, color: Color(0xFF0F172A))),
                  Text('Customer emoji distribution', 
                    style: TextStyle(color: Color(0xFF64748B), fontSize: 12)),
                ],
              ),
              Container(
                padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 6),
                decoration: BoxDecoration(
                  color: const Color(0xFFF1F5F9),
                  borderRadius: BorderRadius.circular(100),
                ),
                child: Text('$total Reviews', 
                  style: const TextStyle(fontSize: 11, fontWeight: FontWeight.bold, color: Color(0xFF475569))),
              ),
            ],
          ),
          const SizedBox(height: 24),
          ...emojiConfig.reversed.map((cfg) {
            final count = summary[cfg['label']] ?? 0;
            final percent = total > 0 ? count / total : 0.0;
            
            return Padding(
              padding: const EdgeInsets.only(bottom: 16),
              child: Row(
                children: [
                  Text(cfg['emoji'], style: const TextStyle(fontSize: 24)),
                  const SizedBox(width: 16),
                  Expanded(
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Row(
                          mainAxisAlignment: MainAxisAlignment.spaceBetween,
                          children: [
                            Text(cfg['label'], 
                              style: const TextStyle(fontSize: 13, fontWeight: FontWeight.w600, color: Color(0xFF334155))),
                            Text('$count', 
                              style: const TextStyle(fontSize: 12, fontWeight: FontWeight.bold, color: Color(0xFF64748B))),
                          ],
                        ),
                        const SizedBox(height: 6),
                        Stack(
                          children: [
                            Container(
                              height: 8,
                              width: double.infinity,
                              decoration: BoxDecoration(
                                color: const Color(0xFFF1F5F9),
                                borderRadius: BorderRadius.circular(4),
                              ),
                            ),
                            AnimatedContainer(
                              duration: const Duration(milliseconds: 500),
                              height: 8,
                              width: MediaQuery.of(context).size.width * 0.5 * percent,
                              decoration: BoxDecoration(
                                color: cfg['color'],
                                borderRadius: BorderRadius.circular(4),
                                boxShadow: [
                                  BoxShadow(
                                    color: (cfg['color'] as Color).withOpacity(0.3),
                                    blurRadius: 4,
                                    offset: const Offset(0, 2),
                                  ),
                                ],
                              ),
                            ),
                          ],
                        ),
                      ],
                    ),
                  ),
                  const SizedBox(width: 12),
                  SizedBox(
                    width: 35,
                    child: Text('${(percent * 100).toStringAsFixed(0)}%', 
                      style: const TextStyle(fontSize: 12, fontWeight: FontWeight.bold, color: Color(0xFF0F172A)),
                      textAlign: TextAlign.end,
                    ),
                  ),
                ],
              ),
            );
          }).toList(),
        ],
      ),
    );
  }

  Widget _buildEmptyState() {
    return const Center(child: Text('No feedback analyzed yet.'));
  }

  Widget _buildSentimentCard() {
    final summary = _insights['sentiment_summary'] ?? {};
    final total = _insights['total_analyzed'] ?? 0;

    return Container(
      padding: const EdgeInsets.all(20),
      decoration: BoxDecoration(
        color: Colors.white, borderRadius: BorderRadius.circular(20),
        border: Border.all(color: const Color(0xFFE2E8F0)),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          const Text('Customer Sentiment', style: TextStyle(fontWeight: FontWeight.bold, fontSize: 16)),
          const SizedBox(height: 4),
          Text('Based on $total analyzed reviews', style: const TextStyle(color: Color(0xFF64748B), fontSize: 12)),
          const SizedBox(height: 20),
          _buildSentimentBar('Positive', (summary['positive'] ?? 0) + (summary['very_positive'] ?? 0), total, Colors.green),
          _buildSentimentBar('Neutral', summary['neutral'] ?? 0, total, Colors.amber),
          _buildSentimentBar('Negative', (summary['negative'] ?? 0) + (summary['very_negative'] ?? 0), total, Colors.red),
        ],
      ),
    );
  }

  Widget _buildSentimentBar(String label, int count, int total, Color color) {
    double percent = total > 0 ? count / total : 0;
    return Padding(
      padding: const EdgeInsets.only(bottom: 12),
      child: Column(
        children: [
          Row(
            mainAxisAlignment: MainAxisAlignment.spaceBetween,
            children: [
              Text(label, style: const TextStyle(fontSize: 13, fontWeight: FontWeight.w500)),
              Text('${(percent * 100).toStringAsFixed(0)}%', style: const TextStyle(fontSize: 13, fontWeight: FontWeight.bold)),
            ],
          ),
          const SizedBox(height: 6),
          ClipRRect(
            borderRadius: BorderRadius.circular(4),
            child: LinearProgressIndicator(
              value: percent,
              backgroundColor: color.withOpacity(0.1),
              valueColor: AlwaysStoppedAnimation<Color>(color),
              minHeight: 8,
            ),
          ),
        ],
      ),
    );
  }

  Widget _buildThemeCard() {
    final themes = (_insights['theme_summary'] as Map? ?? {}).entries.toList();
    themes.sort((a, b) => (b.value as num).compareTo(a.value as num));

    return Container(
      padding: const EdgeInsets.all(20),
      decoration: BoxDecoration(
        color: Colors.white, borderRadius: BorderRadius.circular(20),
        border: Border.all(color: const Color(0xFFE2E8F0)),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          const Text('Top Feedback Themes', style: TextStyle(fontWeight: FontWeight.bold, fontSize: 16)),
          const SizedBox(height: 16),
          ...themes.take(5).map((e) => Padding(
            padding: const EdgeInsets.only(bottom: 12),
            child: Row(
              children: [
                const Icon(LucideIcons.tag, size: 14, color: Color(0xFF0D9488)),
                const SizedBox(width: 12),
                Text(e.key, style: const TextStyle(fontSize: 14)),
                const Spacer(),
                Container(
                  padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 2),
                  decoration: BoxDecoration(color: const Color(0xFFF1F5F9), borderRadius: BorderRadius.circular(8)),
                  child: Text('${e.value}', style: const TextStyle(fontSize: 11, fontWeight: FontWeight.bold)),
                ),
              ],
            ),
          )),
        ],
      ),
    );
  }

  Widget _buildKeywordsSection() {
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        const Padding(
          padding: EdgeInsets.only(left: 4, bottom: 12),
          child: Text('Performance Categories', 
            style: TextStyle(fontWeight: FontWeight.bold, fontSize: 18, color: Color(0xFF0F172A))),
        ),
        _buildCategoryCard('Staff & Hospitality', [
          'Staff Behavior'
        ], LucideIcons.userCheck, const Color(0xFF0D9488)),
        const SizedBox(height: 16),
        _buildCategoryCard('Service Performance', [
          'Service Quality',
          'Service Speed'
        ], LucideIcons.sparkles, Colors.blue),
        const SizedBox(height: 16),
        _buildCategoryCard('Payment & Value', ['Payment'], LucideIcons.banknote, Colors.indigo),
        const SizedBox(height: 16),
        _buildCategoryCard('Shop Facility & Equipment', ['Shop Facility'], LucideIcons.wrench, Colors.orange),
        const SizedBox(height: 16),
        _buildCategoryCard('Place Ambiance & Comfort', ['Place Ambiance'], LucideIcons.home, Colors.pink),
        const SizedBox(height: 16),
        _buildCategoryCard('Booking & Experience', [
          'Booking & Queue',
          'Customer Experience'
        ], LucideIcons.layoutGrid, Colors.purple),
      ],
    );
  }

  Widget _buildCategoryCard(String title, List<String> subCategories, IconData icon, Color color) {
    final compliments = _insights['compliment_themes'] as Map? ?? {};
    final complaints = _insights['complaint_themes'] as Map? ?? {};

    int positiveCount = 0;
    int negativeCount = 0;

    // Filter themes for this category
    // For Ambiance vs Facility, we split based on keywords if needed, 
    // but for now we'll use the themes returned by backend.
    for (var cat in subCategories) {
      positiveCount += (compliments[cat] ?? 0) as int;
      negativeCount += (complaints[cat] ?? 0) as int;
    }

    final total = positiveCount + negativeCount;
    final posPercent = total > 0 ? positiveCount / total : 0.0;

    return Container(
      width: double.infinity,
      padding: const EdgeInsets.all(20),
      decoration: BoxDecoration(
        color: Colors.white, borderRadius: BorderRadius.circular(24),
        border: Border.all(color: const Color(0xFFE2E8F0)),
        boxShadow: [
          BoxShadow(color: Colors.black.withOpacity(0.02), blurRadius: 10, offset: const Offset(0, 4)),
        ],
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Row(
            children: [
              Container(
                padding: const EdgeInsets.all(10),
                decoration: BoxDecoration(color: color.withOpacity(0.1), borderRadius: BorderRadius.circular(12)),
                child: Icon(icon, size: 20, color: color),
              ),
              const SizedBox(width: 14),
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(title, style: const TextStyle(fontWeight: FontWeight.bold, fontSize: 16, color: Color(0xFF0F172A))),
                    Text('$total feedback signals', style: const TextStyle(color: Color(0xFF64748B), fontSize: 12)),
                  ],
                ),
              ),
              if (total > 0)
                Container(
                  padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 4),
                  decoration: BoxDecoration(
                    color: posPercent > 0.7 ? Colors.green.withOpacity(0.1) : (posPercent < 0.4 ? Colors.red.withOpacity(0.1) : Colors.amber.withOpacity(0.1)),
                    borderRadius: BorderRadius.circular(100),
                  ),
                  child: Text(
                    posPercent > 0.7 ? 'Excel' : (posPercent < 0.4 ? 'Alert' : 'Fair'),
                    style: TextStyle(
                      fontSize: 10, 
                      fontWeight: FontWeight.bold, 
                      color: posPercent > 0.7 ? Colors.green : (posPercent < 0.4 ? Colors.red : Colors.amber[800]),
                    ),
                  ),
                ),
            ],
          ),
          if (total > 0) ...[
            const SizedBox(height: 20),
            Row(
              children: [
                Expanded(
                  flex: (posPercent * 100).toInt().clamp(5, 95),
                  child: Container(height: 6, decoration: BoxDecoration(color: Colors.green, borderRadius: BorderRadius.circular(3))),
                ),
                const SizedBox(width: 4),
                Expanded(
                  flex: ((1 - posPercent) * 100).toInt().clamp(5, 95),
                  child: Container(height: 6, decoration: BoxDecoration(color: Colors.red.withOpacity(0.2), borderRadius: BorderRadius.circular(3))),
                ),
              ],
            ),
            const SizedBox(height: 12),
            Row(
              mainAxisAlignment: MainAxisAlignment.spaceBetween,
              children: [
                Row(
                  children: [
                    const Icon(LucideIcons.arrowUpRight, size: 14, color: Colors.green),
                    const SizedBox(width: 4),
                    Text('$positiveCount Compliments', style: const TextStyle(fontSize: 11, color: Colors.green, fontWeight: FontWeight.w600)),
                  ],
                ),
                Row(
                  children: [
                    Text('$negativeCount Complaints', style: const TextStyle(fontSize: 11, color: Color(0xFFEF4444), fontWeight: FontWeight.w600)),
                    const SizedBox(width: 4),
                    const Icon(LucideIcons.arrowDownRight, size: 14, color: Color(0xFFEF4444)),
                  ],
                ),
              ],
            ),
          ] else ...[
            const SizedBox(height: 16),
            const Center(
              child: Text('No categorical data available', 
                style: TextStyle(color: Color(0xFF94A3B8), fontSize: 12, fontStyle: FontStyle.italic)),
            ),
          ],
        ],
      ),
    );
  }

  Widget _buildLatestReviewsSection() {
    final reviews = (_insights['latest_reviews'] as List? ?? []);
    
    return Container(
      width: double.infinity,
      padding: const EdgeInsets.all(20),
      decoration: BoxDecoration(
        color: Colors.white, borderRadius: BorderRadius.circular(20),
        border: Border.all(color: const Color(0xFFE2E8F0)),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          const Text('Latest Customer Reviews', style: TextStyle(fontWeight: FontWeight.bold, fontSize: 16)),
          const SizedBox(height: 16),
          if (reviews.isEmpty)
            const Text('No reviews yet.', style: TextStyle(color: Color(0xFF64748B), fontSize: 13))
          else
            ...reviews.map((r) => Padding(
              padding: const EdgeInsets.only(bottom: 16),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Row(
                    mainAxisAlignment: MainAxisAlignment.spaceBetween,
                    children: [
                      Text(r['emoji_rating'] ?? 'No Rating', 
                        style: const TextStyle(fontSize: 14, fontWeight: FontWeight.bold, color: Color(0xFF0D9488))),
                      Text(_formatDate(r['submitted_at']), 
                        style: const TextStyle(fontSize: 11, color: Color(0xFF64748B))),
                    ],
                  ),
                  const SizedBox(height: 6),
                  Text(r['review_text']?.toString().isEmpty ?? true ? '(No comment)' : r['review_text'],
                    style: const TextStyle(fontSize: 13, color: Color(0xFF334155), height: 1.4)),
                  const Divider(height: 24),
                ],
              ),
            )),
        ],
      ),
    );
  }

  String _formatDate(String? dateStr) {
    if (dateStr == null) return '';
    try {
      final dt = DateTime.parse(dateStr);
      return '${dt.day}/${dt.month}/${dt.year}';
    } catch (_) {
      return '';
    }
  }
}
