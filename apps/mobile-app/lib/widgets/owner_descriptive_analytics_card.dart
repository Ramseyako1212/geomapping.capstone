import 'package:flutter/material.dart';
import 'package:fl_chart/fl_chart.dart';
import 'package:lucide_icons/lucide_icons.dart';
import '../services/feedback_service.dart';
import '../utils/analytics_labels.dart';
import '../screens/owner/feedback_insights_screen.dart';

/// Compact descriptive analytics on the owner home dashboard.
class OwnerDescriptiveAnalyticsCard extends StatefulWidget {
  const OwnerDescriptiveAnalyticsCard({super.key});

  @override
  State<OwnerDescriptiveAnalyticsCard> createState() =>
      _OwnerDescriptiveAnalyticsCardState();
}

class _OwnerDescriptiveAnalyticsCardState
    extends State<OwnerDescriptiveAnalyticsCard> {
  final FeedbackService _feedbackService = FeedbackService();
  Map<String, dynamic> _insights = {};
  bool _loading = true;

  @override
  void initState() {
    super.initState();
    _load();
  }

  Future<void> _load() async {
    final result = await _feedbackService.getShopInsights();
    if (!mounted) return;
    setState(() {
      _loading = false;
      if (result['status'] == 'success') {
        _insights = Map<String, dynamic>.from(result['data'] ?? {});
      }
    });
  }

  @override
  Widget build(BuildContext context) {
    if (_loading) {
      return const SizedBox(
        height: 120,
        child: Center(child: CircularProgressIndicator(color: Color(0xFF0D9488))),
      );
    }

    final total = (_insights['total_analyzed'] as num?)?.toInt() ?? 0;
    if (total == 0) {
      return Container(
        padding: const EdgeInsets.all(16),
        decoration: BoxDecoration(
          color: Colors.white,
          borderRadius: BorderRadius.circular(20),
          border: Border.all(color: const Color(0xFFE2E8F0)),
        ),
        child: Row(
          children: const [
            Icon(LucideIcons.barChart2, color: Color(0xFF94A3B8), size: 28),
            SizedBox(width: 12),
            Expanded(
              child: Text(
                'Feedback analytics will appear when customers leave written reviews.',
                style: TextStyle(fontSize: 12, color: Color(0xFF94A3B8)),
              ),
            ),
          ],
        ),
      );
    }

    final s = _insights['sentiment_summary'] as Map? ?? {};
    final pos = ((s['positive'] ?? 0) as num) + ((s['very_positive'] ?? 0) as num);
    final neu = (s['neutral'] ?? 0) as num;
    final neg = ((s['negative'] ?? 0) as num) + ((s['very_negative'] ?? 0) as num);
    final themes = topThemes(_insights['theme_summary'] as Map?);

    return InkWell(
      onTap: () => Navigator.push(
        context,
        MaterialPageRoute(builder: (_) => const FeedbackInsightsScreen()),
      ),
      borderRadius: BorderRadius.circular(20),
      child: Container(
        padding: const EdgeInsets.all(16),
        decoration: BoxDecoration(
          color: Colors.white,
          borderRadius: BorderRadius.circular(20),
          border: Border.all(color: const Color(0xFFE2E8F0)),
        ),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Row(
              children: [
                const Icon(LucideIcons.pieChart, size: 18, color: Color(0xFF0D9488)),
                const SizedBox(width: 8),
                const Expanded(
                  child: Text(
                    'Customer feedback analytics',
                    style: TextStyle(fontSize: 14, fontWeight: FontWeight.bold),
                  ),
                ),
                Text(
                  '$total analyzed',
                  style: const TextStyle(fontSize: 11, color: Color(0xFF94A3B8)),
                ),
                const Icon(LucideIcons.chevronRight, size: 16, color: Color(0xFF94A3B8)),
              ],
            ),
            const SizedBox(height: 4),
            const Text(
              'Sentiment from written reviews · tap for full insights',
              style: TextStyle(fontSize: 11, color: Color(0xFF94A3B8)),
            ),
            const SizedBox(height: 16),
            Row(
              children: [
                SizedBox(
                  width: 100,
                  height: 100,
                  child: PieChart(
                    PieChartData(
                      sectionsSpace: 2,
                      centerSpaceRadius: 28,
                      sections: [
                        if (pos > 0)
                          PieChartSectionData(
                            value: pos.toDouble(),
                            color: const Color(0xFF10B981),
                            title: '',
                            radius: 22,
                          ),
                        if (neu > 0)
                          PieChartSectionData(
                            value: neu.toDouble(),
                            color: const Color(0xFFF59E0B),
                            title: '',
                            radius: 22,
                          ),
                        if (neg > 0)
                          PieChartSectionData(
                            value: neg.toDouble(),
                            color: const Color(0xFFEF4444),
                            title: '',
                            radius: 22,
                          ),
                      ],
                    ),
                  ),
                ),
                const SizedBox(width: 12),
                Expanded(
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      _legendRow('Positive', pos.toInt(), const Color(0xFF10B981)),
                      _legendRow('Neutral', neu.toInt(), const Color(0xFFF59E0B)),
                      _legendRow('Negative', neg.toInt(), const Color(0xFFEF4444)),
                    ],
                  ),
                ),
              ],
            ),
            if (themes.isNotEmpty) ...[
              const SizedBox(height: 16),
              const Text(
                'Top topics mentioned',
                style: TextStyle(fontSize: 12, fontWeight: FontWeight.w600, color: Color(0xFF0F172A)),
              ),
              const SizedBox(height: 8),
              ...themes.map((e) {
                final max = themes.first.value;
                final pct = max > 0 ? e.value / max : 0.0;
                return Padding(
                  padding: const EdgeInsets.only(bottom: 6),
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Row(
                        mainAxisAlignment: MainAxisAlignment.spaceBetween,
                        children: [
                          Expanded(
                            child: Text(
                              themeLabel(e.key),
                              style: const TextStyle(fontSize: 11, color: Color(0xFF475569)),
                              maxLines: 1,
                              overflow: TextOverflow.ellipsis,
                            ),
                          ),
                          Text('${e.value}', style: const TextStyle(fontSize: 11, fontWeight: FontWeight.bold)),
                        ],
                      ),
                      const SizedBox(height: 4),
                      ClipRRect(
                        borderRadius: BorderRadius.circular(4),
                        child: LinearProgressIndicator(
                          value: pct,
                          minHeight: 6,
                          backgroundColor: const Color(0xFFE2E8F0),
                          color: const Color(0xFF0D9488),
                        ),
                      ),
                    ],
                  ),
                );
              }),
            ],
          ],
        ),
      ),
    );
  }

  Widget _legendRow(String label, int count, Color color) {
    return Padding(
      padding: const EdgeInsets.symmetric(vertical: 2),
      child: Row(
        children: [
          Container(width: 10, height: 10, decoration: BoxDecoration(color: color, shape: BoxShape.circle)),
          const SizedBox(width: 8),
          Text(label, style: const TextStyle(fontSize: 12, color: Color(0xFF475569))),
          const Spacer(),
          Text('$count', style: const TextStyle(fontSize: 12, fontWeight: FontWeight.bold)),
        ],
      ),
    );
  }
}
