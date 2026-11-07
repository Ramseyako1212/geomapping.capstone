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
                      const SizedBox(height: 16),
                      _buildCategorizedSummaryCard(),
                      const SizedBox(height: 24),
                      _buildEmojiSentimentCard(),
                      const SizedBox(height: 24),
                      _buildKeywordsSection(),
                      const SizedBox(height: 24),
                      _buildRecommendationCard(),
                      const SizedBox(height: 24),
                      _buildLatestReviewsSection(),
                    ],
                  ),
                ),
    );
  }

  int _uniqueReviewCountForThemes(List<String> themeKeys, String tone) {
    final rows = (_insights['analyzed_feedbacks'] as List?) ?? [];
    final themeField = tone == 'compliments' ? 'compliment_themes' : 'complaint_themes';
    final ids = <String>{};

    for (final raw in rows) {
      final row = Map<String, dynamic>.from(raw as Map);
      final themes = Map<String, dynamic>.from(row[themeField] as Map? ?? {});
      final matches = themeKeys.any((k) => (themes[k] as num? ?? 0) > 0);
      if (!matches) continue;
      final id = row['feedback_id']?.toString() ?? '';
      if (id.isNotEmpty) ids.add(id);
    }
    return ids.length;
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
          const SizedBox(height: 16),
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
              Expanded(
                child: Text(label, style: const TextStyle(fontSize: 13, fontWeight: FontWeight.w500), overflow: TextOverflow.ellipsis),
              ),
              const SizedBox(width: 8),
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
                Expanded(
                  child: Text(
                    e.key,
                    maxLines: 1,
                    overflow: TextOverflow.ellipsis,
                    style: const TextStyle(fontSize: 14),
                  ),
                ),
                const SizedBox(width: 8),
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
          padding: EdgeInsets.only(left: 4, bottom: 8),
          child: Text('Performance Categories',
              style: TextStyle(fontWeight: FontWeight.bold, fontSize: 18, color: Color(0xFF0F172A))),
        ),
          const Padding(
          padding: EdgeInsets.only(left: 4, bottom: 12),
          child: Text(
            'A review is counted here only when the text or emoji maps to that topic. '
            'Overall ratings without topic words appear under Booking & Experience.',
            style: TextStyle(fontSize: 12, color: Color(0xFF64748B), height: 1.35),
          ),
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

  List<Map<String, dynamic>> _mergeCategoryComments(
    List<String> themeKeys,
    String tone,
  ) {
    final bucket = _insights['category_comments'] as Map? ?? {};
    final seen = <String>{};
    final merged = <Map<String, dynamic>>[];

    for (final key in themeKeys) {
      final block = bucket[key] as Map?;
      if (block == null) continue;
      final list = (block[tone] as List?) ?? [];
      for (final raw in list) {
        final item = Map<String, dynamic>.from(raw as Map);
        final id = item['feedback_id']?.toString() ?? '';
        if (id.isEmpty || seen.contains(id)) continue;
        seen.add(id);
        merged.add(item);
      }
    }

    if (merged.isEmpty) {
      merged.addAll(_mergeFromAnalyzedFeedbacks(themeKeys, tone));
    }

    merged.sort((a, b) {
      final da = DateTime.tryParse(a['submitted_at']?.toString() ?? '') ?? DateTime(2000);
      final db = DateTime.tryParse(b['submitted_at']?.toString() ?? '') ?? DateTime(2000);
      return db.compareTo(da);
    });
    return merged;
  }

  List<Map<String, dynamic>> _mergeFromAnalyzedFeedbacks(
    List<String> themeKeys,
    String tone,
  ) {
    final rows = (_insights['analyzed_feedbacks'] as List?) ?? [];
    final isPraise = tone == 'compliments';
    final themeField = isPraise ? 'compliment_themes' : 'complaint_themes';
    final keywordField = isPraise ? 'compliment_categories' : 'complaint_categories';
    final seen = <String>{};
    final out = <Map<String, dynamic>>[];

    for (final raw in rows) {
      final row = Map<String, dynamic>.from(raw as Map);
      final id = row['feedback_id']?.toString() ?? '';
      if (id.isEmpty || seen.contains(id)) continue;

      final themes = Map<String, dynamic>.from(row[themeField] as Map? ?? {});
      final matched = themeKeys.where((k) => (themes[k] as num? ?? 0) > 0).toList();
      if (matched.isEmpty) continue;

      seen.add(id);
      final keywords = (row[keywordField] as List?)?.map((e) => e.toString()).where((k) => k.isNotEmpty).toList() ?? [];
      out.add({
        'feedback_id': id,
        'customer_name': row['customer_name'],
        'emoji_rating': row['emoji_rating'],
        'review_text': row['review_text'],
        'submitted_at': row['submitted_at'],
        'sentiment_category': row['sentiment_category'],
        'tone': isPraise ? 'compliment' : 'complaint',
        'matched_themes': matched,
        'matched_keywords': keywords,
      });
    }
    return out;
  }

  void _showTransparencySheet({
    required String categoryTitle,
    required bool isPraise,
    required List<Map<String, dynamic>> comments,
    required int signalCount,
  }) {
    final accent = isPraise ? const Color(0xFF10B981) : const Color(0xFFEF4444);
    final title = isPraise ? 'Compliments' : 'Complaints';

    showModalBottomSheet<void>(
      context: context,
      isScrollControlled: true,
      useSafeArea: true,
      backgroundColor: Colors.white,
      shape: const RoundedRectangleBorder(
        borderRadius: BorderRadius.vertical(top: Radius.circular(24)),
      ),
      builder: (ctx) {
        final sheetHeight = MediaQuery.sizeOf(ctx).height * 0.82;
        return SizedBox(
          height: sheetHeight,
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              const SizedBox(height: 10),
              Center(
                child: Container(
                  width: 40,
                  height: 4,
                  decoration: BoxDecoration(
                    color: const Color(0xFFE2E8F0),
                    borderRadius: BorderRadius.circular(2),
                  ),
                ),
              ),
              Padding(
                padding: const EdgeInsets.fromLTRB(20, 16, 12, 8),
                child: Row(
                  children: [
                    Container(
                      padding: const EdgeInsets.all(8),
                      decoration: BoxDecoration(
                        color: accent.withValues(alpha: 0.12),
                        borderRadius: BorderRadius.circular(10),
                      ),
                      child: Icon(
                        isPraise ? LucideIcons.thumbsUp : LucideIcons.thumbsDown,
                        size: 18,
                        color: accent,
                      ),
                    ),
                    const SizedBox(width: 12),
                    Expanded(
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          Text(
                            '$title · $categoryTitle',
                            style: const TextStyle(
                              fontWeight: FontWeight.bold,
                              fontSize: 16,
                              color: Color(0xFF0F172A),
                            ),
                          ),
                          Text(
                            comments.isEmpty
                                ? '$signalCount signal(s) — no linked review text yet'
                                : '${comments.length} review(s) · $signalCount signal(s)',
                            style: const TextStyle(fontSize: 11, color: Color(0xFF64748B)),
                          ),
                        ],
                      ),
                    ),
                    IconButton(
                      onPressed: () => Navigator.pop(ctx),
                      icon: const Icon(LucideIcons.x, size: 20),
                    ),
                  ],
                ),
              ),
              const Divider(height: 1),
              Expanded(
                child: comments.isEmpty
                    ? Padding(
                        padding: const EdgeInsets.all(24),
                        child: Center(
                          child: Text(
                            isPraise
                                ? 'Counts include keyword matches from analyzed reviews. '
                                    'Ask customers to leave a short written comment for full transparency.'
                                : 'No written complaints are linked to this category yet.',
                            textAlign: TextAlign.center,
                            style: const TextStyle(fontSize: 13, color: Color(0xFF64748B), height: 1.45),
                          ),
                        ),
                      )
                    : ListView.builder(
                        padding: const EdgeInsets.fromLTRB(16, 12, 16, 24),
                        itemCount: comments.length,
                        itemBuilder: (_, i) => _buildCommentTile(comments[i], isPraise, showIndex: i + 1),
                      ),
              ),
            ],
          ),
        );
      },
    );
  }

  Widget _buildCategoryCard(String title, List<String> subCategories, IconData icon, Color color) {
    final positiveCount = _uniqueReviewCountForThemes(subCategories, 'compliments');
    final negativeCount = _uniqueReviewCountForThemes(subCategories, 'complaints');

    final total = positiveCount + negativeCount;
    final posPercent = total > 0 ? positiveCount / total : 0.0;
    final shopTotal = _shopReviewCount();
    final lowSample = total > 0 && total < 3;
    final badgeLabel = total == 0
        ? null
        : (lowSample
            ? 'Low sample'
            : (posPercent > 0.7 ? 'Strong' : (posPercent < 0.4 ? 'Alert' : 'Fair')));
    final badgeColor = badgeLabel == 'Strong'
        ? Colors.green
        : (badgeLabel == 'Alert' ? Colors.red : Colors.amber);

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
                    Text(
                      total == 1 ? '1 customer review' : '$total customer reviews',
                      style: const TextStyle(color: Color(0xFF64748B), fontSize: 12),
                    ),
                    if (subCategories.isNotEmpty)
                      Padding(
                        padding: const EdgeInsets.only(top: 6),
                        child: Wrap(
                          spacing: 6,
                          runSpacing: 4,
                          children: subCategories
                              .map((t) => Container(
                                    padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 2),
                                    decoration: BoxDecoration(
                                      color: const Color(0xFFF1F5F9),
                                      borderRadius: BorderRadius.circular(8),
                                    ),
                                    child: Text(
                                      t,
                                      style: const TextStyle(fontSize: 10, color: Color(0xFF64748B), fontWeight: FontWeight.w600),
                                    ),
                                  ))
                              .toList(),
                        ),
                      ),
                  ],
                ),
              ),
              if (badgeLabel != null)
                Container(
                  padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 4),
                  decoration: BoxDecoration(
                    color: badgeColor.withOpacity(0.1),
                    borderRadius: BorderRadius.circular(100),
                  ),
                  child: Text(
                    badgeLabel,
                    style: TextStyle(
                      fontSize: 10,
                      fontWeight: FontWeight.bold,
                      color: badgeLabel == 'Strong'
                          ? Colors.green
                          : (badgeLabel == 'Alert' ? Colors.red : Colors.amber[800]),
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
                    Text(
                      positiveCount == 1 ? '1 Compliment' : '$positiveCount Compliments',
                      style: const TextStyle(fontSize: 11, color: Colors.green, fontWeight: FontWeight.w600),
                    ),
                  ],
                ),
                Row(
                  children: [
                    Text(
                      negativeCount == 1 ? '1 Complaint' : '$negativeCount Complaints',
                      style: const TextStyle(fontSize: 11, color: Color(0xFFEF4444), fontWeight: FontWeight.w600),
                    ),
                    const SizedBox(width: 4),
                    const Icon(LucideIcons.arrowDownRight, size: 14, color: Color(0xFFEF4444)),
                  ],
                ),
              ],
            ),
          ] else ...[
            const SizedBox(height: 16),
            Center(
              child: Text(
                shopTotal > 0
                    ? 'None of the $shopTotal shop reviews mentioned this topic.'
                    : 'No feedback in this category yet.\nCustomer comments will appear here after reviews.',
                textAlign: TextAlign.center,
                style: const TextStyle(color: Color(0xFF94A3B8), fontSize: 12, fontStyle: FontStyle.italic, height: 1.35),
              ),
            ),
          ],
          if (total > 0) ...[
            const SizedBox(height: 14),
            Row(
              children: [
                Expanded(
                  child: OutlinedButton.icon(
                    onPressed: () {
                      final list = _mergeCategoryComments(subCategories, 'compliments');
                      _showTransparencySheet(
                        categoryTitle: title,
                        isPraise: true,
                        comments: list,
                        signalCount: positiveCount,
                      );
                    },
                    icon: const Icon(LucideIcons.eye, size: 16, color: Color(0xFF10B981)),
                    label: Text(
                      'View compliments ($positiveCount)',
                      style: const TextStyle(fontSize: 11, fontWeight: FontWeight.w700, color: Color(0xFF10B981)),
                    ),
                    style: OutlinedButton.styleFrom(
                      foregroundColor: const Color(0xFF10B981),
                      side: const BorderSide(color: Color(0xFFBBF7D0)),
                      padding: const EdgeInsets.symmetric(vertical: 10, horizontal: 8),
                      shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(12)),
                    ),
                  ),
                ),
                const SizedBox(width: 10),
                Expanded(
                  child: OutlinedButton.icon(
                    onPressed: () {
                      final list = _mergeCategoryComments(subCategories, 'complaints');
                      _showTransparencySheet(
                        categoryTitle: title,
                        isPraise: false,
                        comments: list,
                        signalCount: negativeCount,
                      );
                    },
                    icon: const Icon(LucideIcons.eye, size: 16, color: Color(0xFFEF4444)),
                    label: Text(
                      'View complaints ($negativeCount)',
                      style: const TextStyle(fontSize: 11, fontWeight: FontWeight.w700, color: Color(0xFFEF4444)),
                    ),
                    style: OutlinedButton.styleFrom(
                      foregroundColor: const Color(0xFFEF4444),
                      side: const BorderSide(color: Color(0xFFFECDD3)),
                      padding: const EdgeInsets.symmetric(vertical: 10, horizontal: 8),
                      shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(12)),
                    ),
                  ),
                ),
              ],
            ),
          ],
        ],
      ),
    );
  }

  Widget _buildCommentTile(Map<String, dynamic> c, bool isPraise, {int? showIndex}) {
    final text = c['review_text']?.toString().trim() ?? '';
    final emoji = c['emoji_rating']?.toString() ?? '';
    final themes = (c['matched_themes'] as List?)?.map((e) => e.toString()).join(', ') ?? '';
    final keywords = (c['matched_keywords'] as List?)?.map((e) => e.toString()).where((k) => k.isNotEmpty).toList() ?? [];
    final customer = c['customer_name']?.toString().trim() ?? '';
    final sentiment = c['sentiment_category']?.toString() ?? '';
    final date = _formatDate(c['submitted_at']?.toString());
    final displayText = text.isEmpty ? '(No written comment — emoji rating only)' : text;
    final emojiDisplay = _emojiLabel(emoji);
    final isConflictOverridden = (isPraise && (emoji == 'Poor' || emoji == 'Very Poor')) ||
                                 (!isPraise && (emoji == 'Good' || emoji == 'Excellent'));

    return Container(
      width: double.infinity,
      margin: const EdgeInsets.only(bottom: 10),
      padding: const EdgeInsets.all(14),
      decoration: BoxDecoration(
        color: isPraise ? const Color(0xFFF0FDF4) : const Color(0xFFFFF1F2),
        borderRadius: BorderRadius.circular(14),
        border: Border.all(
          color: isPraise ? const Color(0xFFBBF7D0) : const Color(0xFFFECDD3),
        ),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Row(
            children: [
              if (showIndex != null)
                Container(
                  width: 22,
                  height: 22,
                  alignment: Alignment.center,
                  decoration: BoxDecoration(
                    color: isPraise ? const Color(0xFF10B981) : const Color(0xFFEF4444),
                    borderRadius: BorderRadius.circular(6),
                  ),
                  child: Text(
                    '$showIndex',
                    style: const TextStyle(fontSize: 11, fontWeight: FontWeight.bold, color: Colors.white),
                  ),
                ),
              if (showIndex != null) const SizedBox(width: 8),
              Expanded(
                child: Text(
                  customer.isNotEmpty ? customer : 'Customer',
                  style: const TextStyle(fontSize: 13, fontWeight: FontWeight.w800, color: Color(0xFF0F172A)),
                ),
              ),
              if (date.isNotEmpty)
                Text(date, style: const TextStyle(fontSize: 10, color: Color(0xFF94A3B8))),
            ],
          ),
          const SizedBox(height: 8),
          Wrap(
            spacing: 6,
            runSpacing: 4,
            children: [
              if (isConflictOverridden)
                _chip(
                  isPraise ? '🤩 Praise Verified' : '😡 Complaint Verified',
                  isPraise ? const Color(0xFFDCFCE7) : const Color(0xFFFEE2E2),
                )
              else if (emojiDisplay.isNotEmpty)
                _chip(emojiDisplay, isPraise ? const Color(0xFFDCFCE7) : const Color(0xFFFEE2E2)),
              if (sentiment.isNotEmpty)
                _chip('Sentiment: $sentiment', const Color(0xFFF1F5F9)),
              if (themes.isNotEmpty) _chip('Category: $themes', const Color(0xFFE0F2FE)),
            ],
          ),

          const SizedBox(height: 8),
          Text(
            isPraise ? 'What they praised' : 'What they complained about',
            style: TextStyle(
              fontSize: 10,
              fontWeight: FontWeight.w800,
              color: isPraise ? const Color(0xFF059669) : const Color(0xFFDC2626),
              letterSpacing: 0.2,
            ),
          ),
          const SizedBox(height: 4),
          Text(
            displayText,
            style: TextStyle(
              fontSize: 14,
              color: text.isEmpty ? const Color(0xFF94A3B8) : const Color(0xFF334155),
              height: 1.45,
              fontStyle: text.isEmpty ? FontStyle.italic : FontStyle.normal,
            ),
          ),
        ],
      ),
    );
  }

  Widget _chip(String label, Color bg) {
    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 3),
      decoration: BoxDecoration(color: bg, borderRadius: BorderRadius.circular(8)),
      child: Text(label, style: const TextStyle(fontSize: 10, fontWeight: FontWeight.w600, color: Color(0xFF475569))),
    );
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

  Widget _buildCategorizedSummaryCard() {
    final summary = _insights['categorized_summary'] as Map<String, dynamic>? ?? {};
    final averages = summary['category_averages'] as Map<String, dynamic>? ?? {};
    final overallAvg = (summary['overall_average'] as num?)?.toDouble() ?? 0.0;
    final totalCount = (summary['total_categorized_feedbacks'] as num?)?.toInt() ?? 0;
    final topPositive = (summary['top_positive_tags'] as List?) ?? [];
    final topIssues = (summary['top_issue_tags'] as List?) ?? [];

    final categories = [
      {'key': 'service_quality', 'label': 'Service Quality', 'icon': LucideIcons.sparkles},
      {'key': 'staff_performance', 'label': 'Staff Performance', 'icon': LucideIcons.userCheck},
      {'key': 'waiting_time', 'label': 'Waiting Time & Scheduling', 'icon': LucideIcons.clock},
      {'key': 'shop_facilities', 'label': 'Shop Facilities & Comfort', 'icon': LucideIcons.armchair},
      {'key': 'recommendations', 'label': 'Customer Recommendations', 'icon': LucideIcons.thumbsUp},
    ];

    return Container(
      width: double.infinity,
      padding: const EdgeInsets.all(20),
      decoration: BoxDecoration(
        color: Colors.white,
        borderRadius: BorderRadius.circular(24),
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
                decoration: BoxDecoration(
                  color: const Color(0xFF0D9488).withOpacity(0.1),
                  borderRadius: BorderRadius.circular(12),
                ),
                child: const Icon(LucideIcons.barChart2, size: 20, color: Color(0xFF0D9488)),
              ),
              const SizedBox(width: 14),
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    const Text(
                      'Categorized Service Ratings',
                      style: TextStyle(fontWeight: FontWeight.bold, fontSize: 16, color: Color(0xFF0F172A)),
                    ),
                    Text(
                      totalCount > 0
                          ? '$totalCount customer review${totalCount > 1 ? 's' : ''} categorized'
                          : 'Awaiting categorized review submissions',
                      style: const TextStyle(color: Color(0xFF64748B), fontSize: 12),
                    ),
                  ],
                ),
              ),
              if (overallAvg > 0)
                Container(
                  padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 4),
                  decoration: BoxDecoration(
                    color: const Color(0xFF0D9488).withOpacity(0.1),
                    borderRadius: BorderRadius.circular(20),
                  ),
                  child: Row(
                    mainAxisSize: MainAxisSize.min,
                    children: [
                      const Icon(Icons.star_rounded, size: 16, color: Color(0xFF0D9488)),
                      const SizedBox(width: 4),
                      Text(
                        '${overallAvg.toStringAsFixed(1)} / 5.0',
                        style: const TextStyle(fontWeight: FontWeight.bold, fontSize: 12, color: Color(0xFF0D9488)),
                      ),
                    ],
                  ),
                ),
            ],
          ),
          const SizedBox(height: 20),

          // 5 Categories list
          ...categories.map((cat) {
            final key = cat['key'] as String;
            final label = cat['label'] as String;
            final icon = cat['icon'] as IconData;
            final score = (averages[key] as num?)?.toDouble() ?? 5.0;
            final pct = (score / 5.0).clamp(0.0, 1.0);

            return Padding(
              padding: const EdgeInsets.only(bottom: 12),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Row(
                    children: [
                      Icon(icon, size: 14, color: const Color(0xFF64748B)),
                      const SizedBox(width: 6),
                      Expanded(
                        child: Text(
                          label,
                          style: const TextStyle(fontSize: 13, fontWeight: FontWeight.bold, color: Color(0xFF334155)),
                        ),
                      ),
                      Text(
                        '${score.toStringAsFixed(1)} ★',
                        style: const TextStyle(fontSize: 13, fontWeight: FontWeight.w800, color: Color(0xFF0D9488)),
                      ),
                    ],
                  ),
                  const SizedBox(height: 6),
                  ClipRRect(
                    borderRadius: BorderRadius.circular(4),
                    child: LinearProgressIndicator(
                      value: totalCount > 0 ? pct : 0.0,
                      minHeight: 6,
                      backgroundColor: const Color(0xFFF1F5F9),
                      valueColor: const AlwaysStoppedAnimation<Color>(Color(0xFF0D9488)),
                    ),
                  ),
                ],
              ),
            );
          }),

          // Top Positive Highlights
          if (topPositive.isNotEmpty) ...[
            const SizedBox(height: 12),
            const Divider(color: Color(0xFFF1F5F9)),
            const SizedBox(height: 8),
            const Text(
              'TOP POSITIVE HIGHLIGHTS',
              style: TextStyle(fontSize: 11, fontWeight: FontWeight.w900, color: Color(0xFF16A34A), letterSpacing: 0.8),
            ),
            const SizedBox(height: 8),
            Wrap(
              spacing: 6,
              runSpacing: 6,
              children: topPositive.map((t) {
                final tag = (t as Map)['tag']?.toString() ?? '';
                final count = t['count'] ?? 0;
                return Container(
                  padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 4),
                  decoration: BoxDecoration(
                    color: const Color(0xFFDCFCE7),
                    borderRadius: BorderRadius.circular(12),
                    border: Border.all(color: const Color(0xFFBBF7D0)),
                  ),
                  child: Row(
                    mainAxisSize: MainAxisSize.min,
                    children: [
                      Text(
                        tag,
                        style: const TextStyle(fontSize: 11, fontWeight: FontWeight.bold, color: Color(0xFF166534)),
                      ),
                      const SizedBox(width: 6),
                      Container(
                        padding: const EdgeInsets.symmetric(horizontal: 5, vertical: 1),
                        decoration: BoxDecoration(
                          color: const Color(0xFF16A34A),
                          borderRadius: BorderRadius.circular(8),
                        ),
                        child: Text(
                          '$count',
                          style: const TextStyle(fontSize: 9, fontWeight: FontWeight.bold, color: Colors.white),
                        ),
                      ),
                    ],
                  ),
                );
              }).toList(),
            ),
          ],

          // Areas Needing Improvement
          if (topIssues.isNotEmpty) ...[
            const SizedBox(height: 12),
            const Divider(color: Color(0xFFF1F5F9)),
            const SizedBox(height: 8),
            const Text(
              'AREAS NEEDING IMPROVEMENT',
              style: TextStyle(fontSize: 11, fontWeight: FontWeight.w900, color: Color(0xFFD97706), letterSpacing: 0.8),
            ),
            const SizedBox(height: 8),
            Wrap(
              spacing: 6,
              runSpacing: 6,
              children: topIssues.map((t) {
                final tag = (t as Map)['tag']?.toString() ?? '';
                final count = t['count'] ?? 0;
                return Container(
                  padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 4),
                  decoration: BoxDecoration(
                    color: const Color(0xFFFEF3C7),
                    borderRadius: BorderRadius.circular(12),
                    border: Border.all(color: const Color(0xFFFDE68A)),
                  ),
                  child: Row(
                    mainAxisSize: MainAxisSize.min,
                    children: [
                      Text(
                        tag,
                        style: const TextStyle(fontSize: 11, fontWeight: FontWeight.bold, color: Color(0xFF92400E)),
                      ),
                      const SizedBox(width: 6),
                      Container(
                        padding: const EdgeInsets.symmetric(horizontal: 5, vertical: 1),
                        decoration: BoxDecoration(
                          color: const Color(0xFFD97706),
                          borderRadius: BorderRadius.circular(8),
                        ),
                        child: Text(
                          '$count',
                          style: const TextStyle(fontSize: 9, fontWeight: FontWeight.bold, color: Colors.white),
                        ),
                      ),
                    ],
                  ),
                );
              }).toList(),
            ),
          ],
        ],
      ),
    );
  }
}
