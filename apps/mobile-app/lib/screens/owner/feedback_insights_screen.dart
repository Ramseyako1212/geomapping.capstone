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
        title: const Text('Feedback Insights', style: TextStyle(fontWeight: FontWeight.bold)),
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
                      _buildEmojiSentimentCard(),
                      const SizedBox(height: 20),
                      _buildSentimentCard(),
                      const SizedBox(height: 20),
                      _buildThemeCard(),
                      const SizedBox(height: 20),
                      _buildKeywordsSection(),
                      const SizedBox(height: 20),
                      _buildLatestReviewsSection(),
                    ],
                  ),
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
    final compliments = (_insights['compliment_themes'] as Map? ?? {}).keys.toList().cast<String>();
    final complaints = (_insights['complaint_themes'] as Map? ?? {}).keys.toList().cast<String>();

    return Column(
      children: [
        _buildKeywordCard('What Customers Love', compliments, Colors.green, LucideIcons.thumbsUp),
        const SizedBox(height: 20),
        _buildKeywordCard('Areas to Improve', complaints, Colors.orange, LucideIcons.trendingDown),
      ],
    );
  }

  Widget _buildKeywordCard(String title, List<String> items, Color color, IconData icon) {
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
          Row(
            children: [
              Icon(icon, size: 18, color: color),
              const SizedBox(width: 10),
              Text(title, style: const TextStyle(fontWeight: FontWeight.bold, fontSize: 16)),
            ],
          ),
          const SizedBox(height: 16),
          if (items.isEmpty)
            const Text('No trends detected yet.', style: TextStyle(color: Color(0xFF64748B), fontSize: 13))
          else
            Wrap(
              spacing: 8,
              runSpacing: 8,
              children: items.take(10).map((w) => Container(
                padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 6),
                decoration: BoxDecoration(
                  color: color.withOpacity(0.1),
                  borderRadius: BorderRadius.circular(20),
                  border: Border.all(color: color.withOpacity(0.3)),
                ),
                child: Text(w, style: TextStyle(color: color, fontSize: 12, fontWeight: FontWeight.bold)),
              )).toList(),
            ),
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
