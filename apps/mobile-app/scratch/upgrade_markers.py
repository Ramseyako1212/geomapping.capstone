
import sys

def upgrade_markers(file_path):
    with open(file_path, 'r', encoding='utf-8') as f:
        content = f.read()

    # 1. Replace the Emoji Container with Luxury Icon
    old_emoji_container = """                  Container(
                    decoration: BoxDecoration(
                      color: Colors.white,
                      shape: BoxShape.circle,
                      boxShadow: [BoxShadow(color: m.loadColor.withOpacity(0.4), blurRadius: 14, spreadRadius: 2)],
                      border: Border.all(color: m.loadColor, width: 3),
                    ),
                    padding: const EdgeInsets.all(8),
                    child: Text(
                      m.avgRating == 'Excellent' ? '🤩' : 
                      m.avgRating == 'Good' ? '😊' : 
                      m.avgRating == 'Fair' ? '😐' : 
                      m.avgRating == 'Poor' ? '☹️' : '😡',
                      style: const TextStyle(fontSize: 22),
                    ),

                  ),"""
    
    new_luxury_icon = """                  Container(
                    decoration: BoxDecoration(
                      color: Colors.white,
                      shape: BoxShape.circle,
                      boxShadow: [BoxShadow(color: m.loadColor.withOpacity(0.4), blurRadius: 14, spreadRadius: 2)],
                      border: Border.all(color: m.loadColor, width: 2),
                    ),
                    padding: const EdgeInsets.all(10),
                    child: Icon(LucideIcons.droplets, color: m.loadColor, size: 22),
                  ),"""

    # 2. Replace the Shop Name Pill with Executive Design
    old_name_pill = """              Container(
                padding: const EdgeInsets.symmetric(horizontal: 9, vertical: 3),
                decoration: BoxDecoration(
                  color: m.loadColor,
                  borderRadius: BorderRadius.circular(100),
                  boxShadow: [BoxShadow(color: Colors.black.withOpacity(0.15), blurRadius: 6, offset: const Offset(0, 3))],
                ),
                child: Text(
                  m.shopName,
                  maxLines: 1,
                  overflow: TextOverflow.ellipsis,
                  style: const TextStyle(color: Colors.white, fontSize: 10, fontWeight: FontWeight.w900, letterSpacing: 0.3),
                ),
              ),"""

    new_executive_pill = """              Container(
                padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 4),
                decoration: BoxDecoration(
                  color: const Color(0xFF0F172A).withOpacity(0.9),
                  borderRadius: BorderRadius.circular(8),
                  border: Border.all(color: Colors.white12),
                  boxShadow: [BoxShadow(color: Colors.black26, blurRadius: 6, offset: const Offset(0, 3))],
                ),
                child: Text(
                  m.shopName.toUpperCase(),
                  maxLines: 1,
                  overflow: TextOverflow.ellipsis,
                  style: const TextStyle(color: Colors.white, fontSize: 9, fontWeight: FontWeight.w900, letterSpacing: 1.0),
                ),
              ),"""

    # Perform the replacements (handling potential whitespace issues)
    # We use a more flexible replacement if exact match fails
    if old_emoji_container in content:
        content = content.replace(old_emoji_container, new_luxury_icon)
    else:
        # Fallback to a partial match if formatting shifted
        print("Warning: Exact emoji container match failed, trying partial...")
        import re
        content = re.sub(r'child: Text\(\s*m\.avgRating.*?style: const TextStyle\(fontSize: 22\),\s*\),\s*?,?\s*?\),', 
                        'child: Icon(LucideIcons.droplets, color: m.loadColor, size: 22),),', content, flags=re.DOTALL)

    if old_name_pill in content:
        content = content.replace(old_name_pill, new_executive_pill)

    with open(file_path, 'w', encoding='utf-8') as f:
        f.write(content)

if __name__ == "__main__":
    upgrade_markers(sys.argv[1])
