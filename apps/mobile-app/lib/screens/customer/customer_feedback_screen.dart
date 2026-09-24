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
  int _selectedEmojiIndex = -1;
  bool _isLoading = false;

  final List<Map<String, dynamic>> _emojis = [
    {'emoji': '😡', 'label': 'Very Poor', 'color': Colors.red},
    {'emoji': '🙁', 'label': 'Poor', 'color': Colors.orange},
    {'emoji': '😐', 'label': 'Neutral', 'color': Colors.amber},
    {'emoji': '🙂', 'label': 'Good', 'color': Colors.lightGreen},
    {'emoji': '🤩', 'label': 'Excellent', 'color': const Color(0xFF0D9488)},
  ];

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      backgroundColor: Colors.white,
      appBar: AppBar(
        title: const Text('Service Feedback', style: TextStyle(fontWeight: FontWeight.bold)),
        backgroundColor: Colors.white,
        foregroundColor: const Color(0xFF0F172A),
        elevation: 0,
      ),
      body: SingleChildScrollView(
        padding: const EdgeInsets.all(24),
        child: Column(
          children: [
            const Text(
              'How was your car wash experience?',
              style: TextStyle(fontSize: 22, fontWeight: FontWeight.bold, color: Color(0xFF0F172A)),
              textAlign: TextAlign.center,
            ),
            const SizedBox(height: 32),
            Row(
              children: List.generate(_emojis.length, (index) {
                return Expanded(child: _buildEmojiButton(index));
              }),
            ),
            const SizedBox(height: 40),
            TextField(
              controller: _reviewController,
              maxLines: 5,
              decoration: InputDecoration(
                hintText: 'Describe your experience...',
                hintStyle: const TextStyle(color: Color(0xFF94A3B8)),
                filled: true,
                fillColor: const Color(0xFFF1F5F9),
                border: OutlineInputBorder(
                  borderRadius: BorderRadius.circular(20),
                  borderSide: BorderSide.none,
                ),
              ),
            ),
            const SizedBox(height: 32),
            SizedBox(
              width: double.infinity,
              height: 56,
              child: ElevatedButton(
                onPressed: _isLoading ? null : _submitFeedback,
                style: ElevatedButton.styleFrom(
                  backgroundColor: const Color(0xFF0D9488),
                  shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(16)),
                  elevation: 0,
                ),
                child: _isLoading 
                  ? const CircularProgressIndicator(color: Colors.white) 
                  : const Text('Submit Review', style: TextStyle(fontSize: 16, fontWeight: FontWeight.bold, color: Colors.white)),
              ),
            ),
          ],
        ),
      ),
    );
  }

  Widget _buildEmojiButton(int index) {
    final isSelected = _selectedEmojiIndex == index;
    final color = _emojis[index]['color'] as Color;
    return GestureDetector(
      onTap: () => setState(() => _selectedEmojiIndex = index),
      behavior: HitTestBehavior.opaque,
      child: Column(
        children: [
          Container(
            width: 52,
            height: 52,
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
              style: const TextStyle(fontSize: 26, height: 1),
            ),
          ),
          const SizedBox(height: 8),
          FittedBox(
            fit: BoxFit.scaleDown,
            child: Text(
              _emojis[index]['label'] as String,
              maxLines: 1,
              textAlign: TextAlign.center,
              style: TextStyle(
                fontSize: 11,
                fontWeight: isSelected ? FontWeight.w700 : FontWeight.w500,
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
      ScaffoldMessenger.of(context).showSnackBar(const SnackBar(content: Text('Please select an emoji rating.')));
      return;
    }

    // For testing/standalone development, if IDs aren't passed, we'll notify the user
    // In a real flow, these come from the booking history
    if (widget.serviceRecordId == null || widget.shopId == null) {
      ScaffoldMessenger.of(context).showSnackBar(const SnackBar(content: Text('Error: Missing service context. Submission disabled.')));
      return;
    }

    final rating = _emojis[_selectedEmojiIndex]['label'];
    final proceed = await showDialog<bool>(
      context: context,
      builder: (ctx) => AlertDialog(
        title: const Text('Submit Review'),
        content: Text('Submit your "$rating" review for this service?'),
        actions: [
          TextButton(
            onPressed: () => Navigator.pop(ctx, false),
            child: const Text('Cancel'),
          ),
          ElevatedButton(
            onPressed: () => Navigator.pop(ctx, true),
            style: ElevatedButton.styleFrom(backgroundColor: const Color(0xFF0D9488)),
            child: const Text('Submit', style: TextStyle(color: Colors.white)),
          ),
        ],
      ),
    );
    if (proceed != true || !mounted) return;

    setState(() => _isLoading = true);

    final result = await _service.submitFeedback(
      serviceRecordId: widget.serviceRecordId!,
      shopId: widget.shopId!,
      emojiRating: _emojis[_selectedEmojiIndex]['label'],
      reviewText: _reviewController.text,
    );

    if (!mounted) return;
    setState(() => _isLoading = false);

    if (result['status'] == 'success') {
      final data = result['data'];
      final analysis = data?['analysis'];

      String sentimentMsg = "Thank you for your feedback!";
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
      ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text(result['message']), backgroundColor: Colors.red));
    }
  }
}

