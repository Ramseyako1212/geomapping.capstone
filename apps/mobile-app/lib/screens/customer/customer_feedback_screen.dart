import 'package:flutter/material.dart';
import '../../services/feedback_service.dart';

class CustomerFeedbackScreen extends StatefulWidget {
  final String? serviceRecordId;
  final String? shopId;
  
  const CustomerFeedbackScreen({super.key, this.serviceRecordId, this.shopId});

  @override
  State<CustomerFeedbackScreen> createState() => _CustomerFeedbackScreenState();
}

class _CustomerFeedbackScreenState extends State<CustomerFeedbackScreen> {
  final FeedbackService _service = FeedbackService();
  final TextEditingController _reviewController = TextEditingController();
  int _selectedEmojiIndex = 3; // Default to 'Good'
  bool _isLoading = false;

  final Map<String, int> _categoryRatings = {
    'service_quality': 5,
    'staff_performance': 5,
    'waiting_time': 5,
    'shop_facilities': 5,
    'recommendations': 5,
  };

  final Set<String> _positiveTags = {};
  final Set<String> _issueTags = {};

  final List<Map<String, dynamic>> _emojis = [
    {'emoji': '😡', 'label': 'Very Poor', 'color': Colors.red, 'stars': 1},
    {'emoji': '🙁', 'label': 'Poor', 'color': Colors.orange, 'stars': 2},
    {'emoji': '😐', 'label': 'Neutral', 'color': Colors.amber, 'stars': 3},
    {'emoji': '🙂', 'label': 'Good', 'color': Colors.lightGreen, 'stars': 4},
    {'emoji': '🤩', 'label': 'Excellent', 'color': const Color(0xFF0D9488), 'stars': 5},
  ];

  static const List<Map<String, String>> _categories = [
    {
      'key': 'service_quality',
      'label': 'Service Quality',
      'desc': 'Cleanliness, detailing thoroughness, and exterior/interior finish',
    },
    {
      'key': 'staff_performance',
      'label': 'Staff Performance',
      'desc': 'Professionalism, friendliness, and staff attentiveness',
    },
    {
      'key': 'waiting_time',
      'label': 'Waiting Time & Scheduling',
      'desc': 'Punctuality, queue flow, and adherence to estimated duration',
    },
    {
      'key': 'shop_facilities',
      'label': 'Shop Facilities & Experience',
      'desc': 'Cleanliness of waiting lounge, comfortable seating, and amenities',
    },
    {
      'key': 'recommendations',
      'label': 'Service Recommendations',
      'desc': 'Likelihood of recommending this car wash shop to others',
    },
  ];

  static const List<String> _availablePositiveTags = [
    'Spotless Finish',
    'Friendly & Courteous Staff',
    'Fast & On-Time Turnaround',
    'Comfortable Waiting Lounge',
    'Great Value for Price',
    'Thorough Detailing & Vacuum',
    'Clear Staff Communication',
  ];

  static const List<String> _availableIssueTags = [
    'Missed Spots / Stains',
    'Interior Not Thorough',
    'Longer Wait Than Quoted',
    'Waiting Area Needs Cleaning',
    'Pricing Could Be Lower',
    'Staff Communication Issue',
  ];

  double get _calculatedAverageRating {
    int sum = 0;
    _categoryRatings.forEach((_, val) => sum += val);
    return sum / _categoryRatings.length;
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      backgroundColor: const Color(0xFFF8FAFC),
      appBar: AppBar(
        title: const Text('Service Feedback', style: TextStyle(fontWeight: FontWeight.bold, fontSize: 18)),
        backgroundColor: Colors.white,
        foregroundColor: const Color(0xFF0F172A),
        elevation: 0,
      ),
      body: SingleChildScrollView(
        padding: const EdgeInsets.symmetric(horizontal: 20, vertical: 24),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            // Overall Rating Header
            Container(
              padding: const EdgeInsets.all(20),
              decoration: BoxDecoration(
                color: Colors.white,
                borderRadius: BorderRadius.circular(20),
                border: Border.all(color: const Color(0xFFE2E8F0)),
              ),
              child: Column(
                children: [
                  const Text(
                    'How was your car wash experience?',
                    style: TextStyle(fontSize: 18, fontWeight: FontWeight.w900, color: Color(0xFF0F172A)),
                    textAlign: TextAlign.center,
                  ),
                  const SizedBox(height: 6),
                  Text(
                    'Overall Average: ${_calculatedAverageRating.toStringAsFixed(1)} ★',
                    style: const TextStyle(fontSize: 14, fontWeight: FontWeight.w800, color: Color(0xFF0D9488)),
                  ),
                  const SizedBox(height: 20),
                  Row(
                    children: List.generate(_emojis.length, (index) {
                      return Expanded(child: _buildEmojiButton(index));
                    }),
                  ),
                ],
              ),
            ),
            const SizedBox(height: 24),

            // Categorized Ratings Section
            const Text(
              'CATEGORIZED RATINGS',
              style: TextStyle(fontSize: 12, fontWeight: FontWeight.w900, letterSpacing: 1.2, color: Color(0xFF64748B)),
            ),
            const SizedBox(height: 12),
            Container(
              padding: const EdgeInsets.all(18),
              decoration: BoxDecoration(
                color: Colors.white,
                borderRadius: BorderRadius.circular(20),
                border: Border.all(color: const Color(0xFFE2E8F0)),
              ),
              child: Column(
                children: _categories.asMap().entries.map((entry) {
                  final idx = entry.key;
                  final cat = entry.value;
                  final key = cat['key']!;
                  final currentVal = _categoryRatings[key] ?? 5;

                  return Column(
                    children: [
                      if (idx > 0) const Divider(height: 24, color: Color(0xFFF1F5F9)),
                      Row(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          Expanded(
                            child: Column(
                              crossAxisAlignment: CrossAxisAlignment.start,
                              children: [
                                Text(
                                  cat['label']!,
                                  style: const TextStyle(fontWeight: FontWeight.bold, fontSize: 14, color: Color(0xFF0F172A)),
                                ),
                                const SizedBox(height: 2),
                                Text(
                                  cat['desc']!,
                                  style: const TextStyle(fontSize: 11, color: Color(0xFF64748B)),
                                ),
                              ],
                            ),
                          ),
                          const SizedBox(width: 8),
                          _buildStarSelector(
                            currentRating: currentVal,
                            onChanged: (newRating) {
                              setState(() {
                                _categoryRatings[key] = newRating;
                              });
                            },
                          ),
                        ],
                      ),
                    ],
                  );
                }).toList(),
              ),
            ),
            const SizedBox(height: 24),

            // Positive Highlights
            const Text(
              'WHAT WENT GREAT?',
              style: TextStyle(fontSize: 12, fontWeight: FontWeight.w900, letterSpacing: 1.2, color: Color(0xFF16A34A)),
            ),
            const SizedBox(height: 10),
            Wrap(
              spacing: 8,
              runSpacing: 8,
              children: _availablePositiveTags.map((tag) {
                final isSelected = _positiveTags.contains(tag);
                return FilterChip(
                  label: Text(tag),
                  selected: isSelected,
                  selectedColor: const Color(0xFFDCFCE7),
                  checkmarkColor: const Color(0xFF16A34A),
                  labelStyle: TextStyle(
                    fontSize: 12,
                    fontWeight: isSelected ? FontWeight.bold : FontWeight.w500,
                    color: isSelected ? const Color(0xFF166534) : const Color(0xFF334155),
                  ),
                  onSelected: (val) {
                    setState(() {
                      if (val) {
                        _positiveTags.add(tag);
                      } else {
                        _positiveTags.remove(tag);
                      }
                    });
                  },
                );
              }).toList(),
            ),
            const SizedBox(height: 24),

            // Improvement Areas
            const Text(
              'AREAS FOR IMPROVEMENT',
              style: TextStyle(fontSize: 12, fontWeight: FontWeight.w900, letterSpacing: 1.2, color: Color(0xFFD97706)),
            ),
            const SizedBox(height: 10),
            Wrap(
              spacing: 8,
              runSpacing: 8,
              children: _availableIssueTags.map((tag) {
                final isSelected = _issueTags.contains(tag);
                return FilterChip(
                  label: Text(tag),
                  selected: isSelected,
                  selectedColor: const Color(0xFFFEF3C7),
                  checkmarkColor: const Color(0xFFD97706),
                  labelStyle: TextStyle(
                    fontSize: 12,
                    fontWeight: isSelected ? FontWeight.bold : FontWeight.w500,
                    color: isSelected ? const Color(0xFF92400E) : const Color(0xFF334155),
                  ),
                  onSelected: (val) {
                    setState(() {
                      if (val) {
                        _issueTags.add(tag);
                      } else {
                        _issueTags.remove(tag);
                      }
                    });
                  },
                );
              }).toList(),
            ),
            const SizedBox(height: 24),

            // Written Comments
            const Text(
              'WRITTEN COMMENTS & FEEDBACK',
              style: TextStyle(fontSize: 12, fontWeight: FontWeight.w900, letterSpacing: 1.2, color: Color(0xFF64748B)),
            ),
            const SizedBox(height: 10),
            TextField(
              controller: _reviewController,
              maxLines: 4,
              decoration: InputDecoration(
                hintText: 'Share more details about your car wash visit...',
                hintStyle: const TextStyle(color: Color(0xFF94A3B8), fontSize: 13),
                filled: true,
                fillColor: Colors.white,
                contentPadding: const EdgeInsets.all(16),
                enabledBorder: OutlineInputBorder(
                  borderRadius: BorderRadius.circular(16),
                  borderSide: const BorderSide(color: Color(0xFFE2E8F0)),
                ),
                focusedBorder: OutlineInputBorder(
                  borderRadius: BorderRadius.circular(16),
                  borderSide: const BorderSide(color: Color(0xFF0D9488), width: 1.5),
                ),
              ),
            ),
            const SizedBox(height: 32),

            // Submit Button
            SizedBox(
              width: double.infinity,
              height: 54,
              child: ElevatedButton(
                onPressed: _isLoading ? null : _submitFeedback,
                style: ElevatedButton.styleFrom(
                  backgroundColor: const Color(0xFF0D9488),
                  shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(16)),
                  elevation: 0,
                ),
                child: _isLoading 
                  ? const SizedBox(width: 24, height: 24, child: CircularProgressIndicator(color: Colors.white, strokeWidth: 2.5))
                  : const Text('Submit Categorized Review', style: TextStyle(fontSize: 15, fontWeight: FontWeight.bold, color: Colors.white)),
              ),
            ),
            const SizedBox(height: 20),
          ],
        ),
      ),
    );
  }

  Widget _buildStarSelector({required int currentRating, required ValueChanged<int> onChanged}) {
    return Row(
      mainAxisSize: MainAxisSize.min,
      children: List.generate(5, (index) {
        final starVal = index + 1;
        final isFilled = starVal <= currentRating;
        return GestureDetector(
          onTap: () => onChanged(starVal),
          behavior: HitTestBehavior.opaque,
          child: Padding(
            padding: const EdgeInsets.symmetric(horizontal: 2),
            child: Icon(
              isFilled ? Icons.star_rounded : Icons.star_outline_rounded,
              color: isFilled ? const Color(0xFFF59E0B) : const Color(0xFFCBD5E1),
              size: 24,
            ),
          ),
        );
      }),
    );
  }

  Widget _buildEmojiButton(int index) {
    final isSelected = _selectedEmojiIndex == index;
    final color = _emojis[index]['color'] as Color;
    return GestureDetector(
      onTap: () {
        setState(() {
          _selectedEmojiIndex = index;
          final starVal = _emojis[index]['stars'] as int;
          // Synchronize category ratings reasonably
          _categoryRatings.updateAll((key, val) => starVal);
        });
      },
      behavior: HitTestBehavior.opaque,
      child: Column(
        children: [
          Container(
            width: 48,
            height: 48,
            alignment: Alignment.center,
            decoration: BoxDecoration(
              color: isSelected ? color.withOpacity(0.12) : Colors.transparent,
              shape: BoxShape.circle,
              border: Border.all(
                color: isSelected ? color : Colors.transparent,
                width: 2,
              ),
            ),
            child: Text(
              _emojis[index]['emoji'] as String,
              style: const TextStyle(fontSize: 24, height: 1),
            ),
          ),
          const SizedBox(height: 6),
          FittedBox(
            fit: BoxFit.scaleDown,
            child: Text(
              _emojis[index]['label'] as String,
              maxLines: 1,
              textAlign: TextAlign.center,
              style: TextStyle(
                fontSize: 10.5,
                fontWeight: isSelected ? FontWeight.w800 : FontWeight.w500,
                color: isSelected ? color : const Color(0xFF64748B),
              ),
            ),
          ),
        ],
      ),
    );
  }

  void _submitFeedback() async {
    if (_selectedEmojiIndex == -1) {
      ScaffoldMessenger.of(context).showSnackBar(const SnackBar(content: Text('Please select an overall emoji rating.')));
      return;
    }

    if (widget.serviceRecordId == null || widget.shopId == null) {
      ScaffoldMessenger.of(context).showSnackBar(const SnackBar(content: Text('Error: Missing service context. Submission disabled.')));
      return;
    }

    final rating = _emojis[_selectedEmojiIndex]['label'];
    final proceed = await showDialog<bool>(
      context: context,
      builder: (ctx) => AlertDialog(
        shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(16)),
        title: const Text('Submit Categorized Review', style: TextStyle(fontWeight: FontWeight.bold, fontSize: 17)),
        content: Text('Submit your "$rating" rating and category feedback for this service?'),
        actions: [
          TextButton(
            onPressed: () => Navigator.pop(ctx, false),
            child: const Text('Cancel', style: TextStyle(color: Color(0xFF64748B))),
          ),
          ElevatedButton(
            onPressed: () => Navigator.pop(ctx, true),
            style: ElevatedButton.styleFrom(
              backgroundColor: const Color(0xFF0D9488),
              shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(8)),
            ),
            child: const Text('Confirm Submit', style: TextStyle(color: Colors.white, fontWeight: FontWeight.bold)),
          ),
        ],
      ),
    );
    if (proceed != true || !mounted) return;

    setState(() => _isLoading = true);

    final overallRating = (_emojis[_selectedEmojiIndex]['stars'] as num).toInt();

    final result = await _service.submitFeedback(
      serviceRecordId: widget.serviceRecordId!,
      shopId: widget.shopId!,
      emojiRating: _emojis[_selectedEmojiIndex]['label'],
      reviewText: _reviewController.text.trim(),
      overallRating: overallRating,
      categoryRatings: Map<String, int>.from(_categoryRatings),
      positiveTags: _positiveTags.toList(),
      issueTags: _issueTags.toList(),
    );

    if (!mounted) return;
    setState(() => _isLoading = false);

    if (result['status'] == 'success') {
      final data = result['data'];
      final analysis = data?['analysis'];

      String sentimentMsg = "Thank you for your valuable feedback!";
      String sentimentEmoji = "🙏";

      if (analysis != null) {
        final cat = analysis['sentiment_category'] as String?;
        if (cat == 'very_positive') {
          sentimentMsg = "Excellent! We're thrilled you loved the experience!";
          sentimentEmoji = "🤩";
        } else if (cat == 'positive') {
          sentimentMsg = "Thanks! Great to hear you had a good experience.";
          sentimentEmoji = "😊";
        } else if (cat == 'neutral') {
          sentimentMsg = "Thank you for your honest feedback!";
          sentimentEmoji = "😐";
        } else if (cat == 'negative') {
          sentimentMsg = "We're sorry to hear that. We'll work on improving!";
          sentimentEmoji = "🙏";
        } else if (cat == 'very_negative') {
          sentimentMsg = "We sincerely apologize. Your feedback will help us improve.";
          sentimentEmoji = "🙏";
        }
      }

      if (!mounted) return;
      showDialog(
        context: context,
        builder: (context) => AlertDialog(
          shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(20)),
          title: Text('$sentimentEmoji Review Submitted!'),
          content: Text(sentimentMsg),
          actions: [
            TextButton(
              onPressed: () {
                Navigator.pop(context);
                Navigator.pop(context, true);
              },
              child: const Text('Close', style: TextStyle(fontWeight: FontWeight.bold, color: Color(0xFF0D9488))),
            ),
          ],
        ),
      );
    } else {
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(
          content: Text(result['message'] ?? 'Failed to submit feedback'),
          backgroundColor: Colors.red,
        ),
      );
    }
  }
}
