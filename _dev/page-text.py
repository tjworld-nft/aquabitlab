#!/usr/bin/env python3
"""原稿の文字だけを短く見る： python3 _dev/page-text.py 名前"""
import sys, re, os
for n in sys.argv[1:]:
    s = open(os.path.join(os.path.dirname(__file__), '..', 'src', 'pages', n + '.html')).read(); i = s.index('@-->') + 4; b = s[i:]
    b = re.sub(r'<svg.*?</svg>|<!--.*?-->|\{\{[^}]*\}\}', '', b, flags=re.S); b = re.sub(r'\s+', ' ', b)
    b = re.sub(r'<a [^>]*href="([^"]*)"[^>]*>(.*?)</a>', lambda m: f'[{re.sub("<[^>]+>", "", m.group(2)).strip()}]({m.group(1)})', b)
    b = re.sub(r'<img [^>]*src="([^"]*)"[^>]*>', lambda m: f'〔{m.group(1).split("/")[-1]}〕', b)
    b = re.sub(r'<h([1-4])[^>]*>', lambda m: '\n' + '#' * int(m.group(1)) + ' ', b); b = re.sub(r'</?(p|li|div|section|dt|dd|tr|figure|details|summary)[^>]*>', '\n', b); b = re.sub(r'<[^>]+>', '', b)
    b = '\n'.join(x.strip() for x in b.split('\n') if x.strip()); print(f'===== {n}\n{b}')
