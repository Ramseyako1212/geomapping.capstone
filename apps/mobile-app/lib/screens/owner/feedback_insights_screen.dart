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
                      _buildSentimentCard(),
                      const SizedBox(height: 20),
                      _buildThemeCard(),
                      const SizedBox(height: 20),
                      _buildKeywordsSection(),
                    ],
                  ),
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
    final compliments = (_insights['top_compliments'] as Map? ?? {}).keys.toList().cast<String>();
    final complaints = (_insights['top_complaints'] as Map? ?? {}).keys.toList().cast<String>();

    return Column(
      children: [
        _buildKeywordCard('What Customers Love', compliments, Colors.green),
        const SizedBox(height: 20),
        _buildKeywordCard('Areas to Improve', complaints, Colors.orange),
      ],
    );
  }

  Widget _buildKeywordCard(String title, List<String> words, Color color) {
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
          Text(title, style: const TextStyle(fontWeight: FontWeight.bold, fontSize: 16)),
          const SizedBox(height: 16),
          if (words.isEmpty)
            const Text('No trends detected yet.', style: TextStyle(color: Color(0xFF64748B), fontSize: 13))
          else
            Wrap(
              spacing: 8,
              runSpacing: 8,
              children: words.take(10).map((w) => Container(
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
}
