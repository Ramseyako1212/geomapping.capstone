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

  Future<void> _loadInsights({bool reanalyze = false}) async {
    setState(() => _isLoading = true);
    if (reanalyze) {
      await _service.reanalyzeShopFeedback();
    }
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
          IconButton(
            onPressed: () => _loadInsights(reanalyze: true),
            icon: const Icon(LucideIcons.refreshCw, size: 20),
          ),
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
                      _buildCoverageCard(),
                      const SizedBox(height: 24),
                      _buildEmojiSentimentCard(),
                      const SizedBox(height: 24),
                      _buildRecommendationCard(),
                      const SizedBox(height: 24),
                      _buildLatestReviewsSection(),
                    ],
                  ),
                ),
    );
  }

  int _shopReviewCount() {
    final coverage = _insights['coverage'] as Map?;
    final fromCoverage = (coverage?['total_reviews'] as num?)?.toInt();
    if (fromCoverage != null) return fromCoverage;
    return (_insights['total_feedbacks'] as num?)?.toInt() ?? 0;
  }

  Widget _buildCoverageCard() {
    final total = _shopReviewCount();
    final coverage = _insights['coverage'] as Map? ?? {};
    final tagged = (coverage['categorized_reviews'] as num?)?.toInt() ?? 0;
    final untagged = (coverage['unclassified_reviews'] as num?)?.toInt() ?? 0;
    if (total <= 0) return const SizedBox.shrink();

    return Container(
      width: double.infinity,
      padding: const EdgeInsets.all(16),
      decoration: BoxDecoration(
        color: Colors.white,
        borderRadius: BorderRadius.circular(20),
        border: Border.all(color: const Color(0xFFE2E8F0)),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Text(
            total == 1 ? '1 customer review in this shop' : '$total customer reviews in this shop',
            style: const TextStyle(fontWeight: FontWeight.bold, fontSize: 16, color: Color(0xFF0F172A)),
          ),
          const SizedBox(height: 6),
          Text(
            untagged == 0
                ? '$tagged assigned to a topic. Empty category cards mean customers did not mention that topic.'
                : '$tagged assigned to a topic · $untagged not tagged (neutral or no topic words).',
            style: const TextStyle(fontSize: 12, color: Color(0xFF64748B), height: 1.35),
          ),
        ],
      ),
    );
  }

  Widget _buildRecommendationCard() {
    final complaints =
        (_insights['complaint_review_counts'] as Map?) ?? (_insights['complaint_themes'] as Map? ?? {});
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

    if (topCategory.isEmpty || maxCount < 2) return const SizedBox.shrink();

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

    final List<Map<String, dynamic>> starConfig = [
      {'stars': 5, 'label': '5 Stars (Excellent)', 'count': (summary['5'] ?? summary['Excellent'] ?? 0)},
      {'stars': 4, 'label': '4 Stars (Very Good)', 'count': (summary['4'] ?? summary['Good'] ?? 0)},
      {'stars': 3, 'label': '3 Stars (Good/Neutral)', 'count': (summary['3'] ?? summary['Neutral'] ?? summary['Fair'] ?? 0)},
      {'stars': 2, 'label': '2 Stars (Fair)', 'count': (summary['2'] ?? summary['Poor'] ?? 0)},
      {'stars': 1, 'label': '1 Star (Poor)', 'count': (summary['1'] ?? summary['Very Poor'] ?? 0)},
    ];

    double sum = 0;
    int reviewCount = 0;
    for (final cfg in starConfig) {
      final c = (cfg['count'] as num).toInt();
      final s = (cfg['stars'] as num).toInt();
      sum += (s * c);
      reviewCount += c;
    }
    final avgRating = reviewCount > 0 ? (sum / reviewCount).toStringAsFixed(1) : 'New';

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
            children: [
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    const Text(
                      'Rating Breakdown',
                      maxLines: 1,
                      overflow: TextOverflow.ellipsis,
                      style: TextStyle(fontWeight: FontWeight.bold, fontSize: 18, color: Color(0xFF0F172A)),
                    ),
                    Text(
                      avgRating == 'New' ? 'No customer reviews yet' : 'Overall Average: $avgRating ★',
                      maxLines: 1,
                      overflow: TextOverflow.ellipsis,
                      style: const TextStyle(color: Color(0xFFB45309), fontSize: 13, fontWeight: FontWeight.bold),
                    ),
                  ],
                ),
              ),
              const SizedBox(width: 8),
              Container(
                padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 6),
                decoration: BoxDecoration(
                  color: const Color(0xFFFEF3C7),
                  borderRadius: BorderRadius.circular(100),
                ),
                child: Text(
                  '$total Reviews',
                  maxLines: 1,
                  overflow: TextOverflow.ellipsis,
                  style: const TextStyle(fontSize: 11, fontWeight: FontWeight.bold, color: Color(0xFF92400E)),
                ),
              ),
            ],
          ),
          const SizedBox(height: 24),
          ...starConfig.map((cfg) {
            final count = (cfg['count'] as num).toInt();
            final percent = total > 0 ? count / total : 0.0;
            final stars = cfg['stars'] as int;

            return Padding(
              padding: const EdgeInsets.only(bottom: 14),
              child: Row(
                children: [
                  Row(
                    mainAxisSize: MainAxisSize.min,
                    children: [
                      Text('$stars', style: const TextStyle(fontSize: 13, fontWeight: FontWeight.bold, color: Color(0xFF334155))),
                      const SizedBox(width: 2),
                      const Icon(Icons.star_rounded, size: 16, color: Colors.amber),
                    ],
                  ),
                  const SizedBox(width: 12),
                  Expanded(
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Row(
                          mainAxisAlignment: MainAxisAlignment.spaceBetween,
                          children: [
                            Text(cfg['label'],
                              style: const TextStyle(fontSize: 12, fontWeight: FontWeight.w600, color: Color(0xFF475569))),
                            Text('$count',
                              style: const TextStyle(fontSize: 12, fontWeight: FontWeight.bold, color: Color(0xFF64748B))),
                          ],
                        ),
                        const SizedBox(height: 5),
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
                              width: MediaQuery.of(context).size.width * 0.45 * percent,
                              decoration: BoxDecoration(
                                color: Colors.amber.shade600,
                                borderRadius: BorderRadius.circular(4),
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

  String _emojiLabel(String emoji) {
    const map = {
      'Excellent': '🤩 Excellent',
      'Good': '🙂 Good',
      'Neutral': '😐 Neutral',
      'Poor': '🙁 Poor',
      'Very Poor': '😡 Very Poor',
    };
    return map[emoji] ?? emoji;
  }

  String _customerNameForReview(Map<String, dynamic> r) {
    final direct = r['customer_name']?.toString().trim() ?? '';
    if (direct.isNotEmpty) return direct;

    final id = r['feedback_id']?.toString();
    if (id != null) {
      for (final raw in (_insights['analyzed_feedbacks'] as List? ?? [])) {
        final row = Map<String, dynamic>.from(raw as Map);
        if (row['feedback_id']?.toString() == id) {
          final name = row['customer_name']?.toString().trim() ?? '';
          if (name.isNotEmpty) return name;
        }
      }
    }
    return 'Customer';
  }

  Color _ratingColor(String? rating) {
    switch (rating?.trim()) {
      case 'Excellent':
      case 'Good':
        return const Color(0xFF10B981);
      case 'Poor':
      case 'Very Poor':
        return const Color(0xFFEF4444);
      default:
        return const Color(0xFF0D9488);
    }
  }

  Widget _buildLatestReviewsSection() {
    final reviews = (_insights['latest_reviews'] as List? ?? []);

    return Container(
      width: double.infinity,
      padding: const EdgeInsets.all(20),
      decoration: BoxDecoration(
        color: Colors.white,
        borderRadius: BorderRadius.circular(20),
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
            ...reviews.map((raw) {
              final r = Map<String, dynamic>.from(raw as Map);
              final name = _customerNameForReview(r);
              final rating = r['emoji_rating']?.toString() ?? 'No Rating';
              final ratingColor = _ratingColor(r['emoji_rating']?.toString());
              final comment = r['review_text']?.toString().trim() ?? '';
              final initial = name.isNotEmpty ? name[0].toUpperCase() : '?';

              return Padding(
                padding: const EdgeInsets.only(bottom: 16),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Row(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        CircleAvatar(
                          radius: 18,
                          backgroundColor: const Color(0xFF0D9488).withValues(alpha: 0.1),
                          child: Text(
                            initial,
                            style: const TextStyle(
                              color: Color(0xFF0D9488),
                              fontWeight: FontWeight.bold,
                              fontSize: 14,
                            ),
                          ),
                        ),
                        const SizedBox(width: 12),
                        Expanded(
                          child: Column(
                            crossAxisAlignment: CrossAxisAlignment.start,
                            children: [
                              Row(
                                children: [
                                  Expanded(
                                    child: Text(
                                      name,
                                      style: const TextStyle(
                                        fontSize: 14,
                                        fontWeight: FontWeight.w800,
                                        color: Color(0xFF0F172A),
                                      ),
                                    ),
                                  ),
                                  Text(
                                    _formatDate(r['submitted_at']?.toString()),
                                    style: const TextStyle(fontSize: 11, color: Color(0xFF64748B)),
                                  ),
                                ],
                              ),
                              const SizedBox(height: 4),
                              Row(
                                children: [
                                  Row(
                                    mainAxisSize: MainAxisSize.min,
                                    children: List.generate(5, (i) {
                                      final rawVal = rating.trim();
                                      double s = 4.0;
                                      final p = double.tryParse(rawVal);
                                      if (p != null) s = p;
                                      else if (rawVal == 'Excellent') s = 5.0;
                                      else if (rawVal == 'Good') s = 4.0;
                                      else if (rawVal == 'Neutral' || rawVal == 'Fair') s = 3.0;
                                      else if (rawVal == 'Poor') s = 2.0;
                                      else if (rawVal == 'Very Poor') s = 1.0;
                                      return Icon(
                                        i < s.round() ? Icons.star_rounded : Icons.star_outline_rounded,
                                        size: 15,
                                        color: i < s.round() ? Colors.amber : const Color(0xFFCBD5E1),
                                      );
                                    }),
                                  ),
                                ],
                              ),
                            ],
                          ),
                        ),
                      ],
                    ),
                    const SizedBox(height: 8),
                    Padding(
                      padding: const EdgeInsets.only(left: 48),
                      child: Text(
                        comment.isEmpty ? '(No written comment)' : comment,
                        style: TextStyle(
                          fontSize: 13,
                          color: comment.isEmpty ? const Color(0xFF94A3B8) : const Color(0xFF334155),
                          height: 1.4,
                          fontStyle: comment.isEmpty ? FontStyle.italic : FontStyle.normal,
                        ),
                      ),
                    ),
                    const Divider(height: 24),
                  ],
                ),
              );
            }),
        ],
      ),
    );
  }

  String _aiSentimentLabel(String? category) {
    const map = {
      'very_positive': 'Very positive',
      'positive': 'Positive',
      'neutral': 'Mixed / neutral',
      'negative': 'Negative',
      'very_negative': 'Very negative',
    };
    return map[category?.trim()] ?? '';
  }

  String _reviewSentimentLine({required String emojiRating, String? aiCategory}) {
    final emoji = _emojiLabel(emojiRating);
    final ai = _aiSentimentLabel(aiCategory);
    if (ai.isEmpty) return emoji;
    return '$emoji · $ai';
  }

  Color _sentimentLineColor({required String emojiRating, String? aiCategory}) {
    final category = aiCategory?.trim();
    if (category == 'very_positive' || category == 'positive') {
      return const Color(0xFF10B981);
    }
    if (category == 'very_negative' || category == 'negative') {
      return const Color(0xFFEF4444);
    }
    if (category == 'neutral') {
      return const Color(0xFFF59E0B);
    }
    return _ratingColor(emojiRating);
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
