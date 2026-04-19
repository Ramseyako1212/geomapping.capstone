import 'package:flutter/material.dart';
import 'package:lucide_icons/lucide_icons.dart';

class CustomerFeedbackScreen extends StatefulWidget {
  const CustomerFeedbackScreen({super.key});

  @override
  State<CustomerFeedbackScreen> createState() => _CustomerFeedbackScreenState();
}

class _CustomerFeedbackScreenState extends State<CustomerFeedbackScreen> {
  int _selectedEmojiIndex = -1;
  final TextEditingController _reviewController = TextEditingController();
  bool _isAnalyzing = false;
  String? _sentimentResult;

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
              mainAxisAlignment: MainAxisAlignment.spaceAround,
              children: List.generate(_emojis.length, (index) {
                return _buildEmojiButton(index);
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
            if (_sentimentResult != null) _buildSentimentResult(),
            const SizedBox(height: 32),
            SizedBox(
              width: double.infinity,
              height: 56,
              child: ElevatedButton(
                onPressed: _isAnalyzing ? null : _submitFeedback,
                style: ElevatedButton.styleFrom(
                  backgroundColor: const Color(0xFF0D9488),
                  shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(16)),
                  elevation: 0,
                ),
                child: _isAnalyzing 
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
    bool isSelected = _selectedEmojiIndex == index;
    return GestureDetector(
      onTap: () => setState(() => _selectedEmojiIndex = index),
      child: Column(
        children: [
          Container(
            padding: const EdgeInsets.all(12),
            decoration: BoxDecoration(
              color: isSelected ? _emojis[index]['color'].withOpacity(0.1) : Colors.transparent,
              shape: BoxShape.circle,
              border: Border.all(
                color: isSelected ? _emojis[index]['color'] : Colors.transparent,
                width: 2,
              ),
            ),
            child: Text(
              _emojis[index]['emoji'],
              style: const TextStyle(fontSize: 32),
            ),
          ),
          const SizedBox(height: 8),
          Text(
            _emojis[index]['label'],
            style: TextStyle(
              fontSize: 10,
              fontWeight: isSelected ? FontWeight.bold : FontWeight.normal,
              color: isSelected ? _emojis[index]['color'] : const Color(0xFF64748B),
            ),
          ),
        ],
      ),
    );
  }

  Widget _buildSentimentResult() {
    return Container(
      padding: const EdgeInsets.all(16),
      decoration: BoxDecoration(
        color: const Color(0xFF0F172A).withOpacity(0.05),
        borderRadius: BorderRadius.circular(20),
        border: Border.all(color: const Color(0xFFE2E8F0)),
      ),
      child: Row(
        children: [
          const Icon(LucideIcons.brain, color: Color(0xFF0D9488)),
          const SizedBox(width: 12),
          Text(
            'Sentiment Result: $_sentimentResult',
            style: const TextStyle(fontWeight: FontWeight.bold, color: Color(0xFF0F172A)),
          ),
        ],
      ),
    );
  }

  void _submitFeedback() async {
    if (_selectedEmojiIndex == -1) {
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(content: Text('Please select an emoji rating.')),
      );
      return;
    }

    setState(() => _isAnalyzing = true);

    // Simulate VADER Sentiment Analysis
    await Future.delayed(const Duration(seconds: 1));
    
    String text = _reviewController.text.toLowerCase();
    String sentiment = 'Neutral';
    if (text.contains('good') || text.contains('great') || text.contains('best') || text.contains('happy')) {
      sentiment = 'Positive';
    } else if (text.contains('bad') || text.contains('poor') || text.contains('worst') || text.contains('wait')) {
      sentiment = 'Negative';
    }

    setState(() {
      _sentimentResult = sentiment;
      _isAnalyzing = false;
    });

    // Final Success Message
    showDialog(
      context: context,
      builder: (context) => AlertDialog(
        title: const Text('Review Submitted!'),
        content: Text('Thank you! Our AI detected this as a $sentiment review.'),
        actions: [
          TextButton(
            onPressed: () {
              Navigator.pop(context); // Dialog
              Navigator.pop(context); // Feedback Screen
            },
            child: const Text('Close'),
          ),
        ],
      ),
    );
  }
}
