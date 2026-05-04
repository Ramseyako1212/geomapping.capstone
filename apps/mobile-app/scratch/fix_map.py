
import sys

def fix_file(file_path):
    with open(file_path, 'r', encoding='utf-8') as f:
        lines = f.readlines()
    
    # Indices are 0-based
    # We want to skip from line 1647 (index 1646) to line 1840 (index 1839)
    # Correct structure should be: 0..1645 and 1840..end
    
    new_lines = lines[0:1646] + lines[1840:]
    
    # Add the missing _UserLocationMarker at the end
    marker_code = """

class _UserLocationMarker extends StatefulWidget {
  final double heading;
  const _UserLocationMarker({required this.heading});

  @override
  State<_UserLocationMarker> createState() => _UserLocationMarkerState();
}

class _UserLocationMarkerState extends State<_UserLocationMarker> with SingleTickerProviderStateMixin {
  late AnimationController _pulseController;

  @override
  void initState() {
    super.initState();
    _pulseController = AnimationController(
      vsync: this,
      duration: const Duration(seconds: 2),
    )..repeat();
  }

  @override
  void dispose() {
    _pulseController.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    return Stack(
      alignment: Alignment.center,
      clipBehavior: Clip.none,
      children: [
        ScaleTransition(
          scale: Tween(begin: 1.0, end: 2.2).animate(
            CurvedAnimation(parent: _pulseController, curve: Curves.easeOut),
          ),
          child: FadeTransition(
            opacity: Tween(begin: 0.5, end: 0.0).animate(
              CurvedAnimation(parent: _pulseController, curve: Curves.easeOut),
            ),
            child: Container(
              width: 18, height: 18,
              decoration: const BoxDecoration(color: Colors.blue, shape: BoxShape.circle),
            ),
          ),
        ),
        Transform.rotate(
          angle: widget.heading * (math.pi / 180),
          child: Transform.translate(
            offset: const Offset(0, -16),
            child: const Icon(Icons.arrow_drop_up, size: 32, color: Colors.blue, shadows: [Shadow(color: Colors.white, blurRadius: 4)]),
          ),
        ),
        Container(
          width: 16, height: 16,
          decoration: BoxDecoration(
            color: Colors.blue, shape: BoxShape.circle,
            border: Border.all(color: Colors.white, width: 3),
            boxShadow: [BoxShadow(color: Colors.blue.withOpacity(0.5), blurRadius: 8, offset: const Offset(0, 2))],
          ),
        ),
      ],
    );
  }
}
"""
    # Check if it already has it (though I suspect it doesn't)
    content = "".join(new_lines)
    if "_UserLocationMarker" not in content:
        content += marker_code
        
    with open(file_path, 'w', encoding='utf-8') as f:
        f.write(content)

if __name__ == "__main__":
    fix_file(sys.argv[1])
