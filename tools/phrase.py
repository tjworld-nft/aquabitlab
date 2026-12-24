"""言葉のまとまりで折り返すための印（<wbr>）を、書き出す HTML に入れる。
   Chrome は word-break: auto-phrase で同じことを自分でする。Safari にはまだ無いので、組み立てる時に入れておく。
   見える文字は変わらない（<wbr> は「ここで折ってよい」の印）。辞書は使わず、字の種類の変わり目で見つける。"""
import re

HIRA = r"ぁ-ゖ"
OTHER = r"一-龯々〆ァ-ヺA-Za-z0-9０-９¥"
OPEN = r"「『（“〈【"
CLOSE = r"、。」』）”〉】！？…・ー〜"
# ひらがな → 漢字・カタカナ・英数字・かっこ、読点や閉じかっこ → 次の言葉
A = re.compile(rf"(?<=[{HIRA}])(?=[{OTHER}{OPEN}])")
B = re.compile(rf"(?<=[、。」』）”〉】！？・])(?=[^{CLOSE}を\s])")
C = re.compile(rf"(?<=[一-龯ァ-ヺー0-9A-Za-z])(?=[{OPEN}])")
# 途中で折ると読みにくい言葉
KEEP = ["海の学校", "海の回数券", "取り組み", "取り組", "申し込み", "申し込", "問い合わせ", "受け付け", "受け取り", "受け取", "使い分け", "繰り返し", "見積もり", "手書き", "打ち合わせ", "書き換え",
        "思い出", "切り抜き", "立ち上げ", "引き受け", "棚卸し", "迷い込", "振り返り", "絞り込み", "組み立て", "積み重ね", "読み物", "読みもの", "いきもの", "生き物", "書き込み", "取り消し", "取り消",
        "取り戻", "日めくり", "引き直し", "書きなお", "見つけ", "見つか", "気づき", "お客", "ご相談", "お見積", "お仕事", "お店", "お話", "お経", "お返事", "お名前", "お問い", "ご確認", "ご予算", "ご連絡", "ご利用",
        "ご提案", "ご予約", "お支払", "お仏壇", "お線香", "お茶", "お水", "お渡し", "ご案内", "ご依頼", "お寺", "お正月", "お知らせ", "ご意見", "お時間", "お使い", "ご契約", "お急ぎ", "仏のたとえ"]
KEEP_RE = re.compile("|".join(map(re.escape, sorted(KEEP, key=len, reverse=True))))
JA = re.compile(r"[ぁ-ゖァ-ヺ一-龯]")
SKIP = {"button", "script", "style", "textarea", "svg", "code", "option", "pre", "title"}


def split(t: str) -> str:
    if len(JA.findall(t)) < 6:
        return t
    bad = set()
    for m in KEEP_RE.finditer(t):
        bad.update(range(m.start() + 1, m.end()))
    cut = sorted({m.start() for r in (A, B, C) for m in r.finditer(t)} - bad - {0, len(t)})
    out, last = [], 0
    for c in cut:
        if c - last < 2 and t[c - 1] not in "、。":      # 1文字だけのまとまりは作らない
            continue
        out.append(t[last:c]); last = c
    out.append(t[last:])
    return "<wbr>".join(out)


def phrase(html: str) -> str:
    """タグの外の文字だけに印を入れる"""
    stack, out = [], []
    for tok in re.split(r"(<[^>]+>|&[a-z#0-9]+;)", html):
        if tok.startswith("<"):
            m = re.match(r"<(/?)([a-zA-Z0-9]+)", tok)
            btn = m and m.group(2).lower() == "a" and ((m.group(1) and stack and stack[-1] == "a") or re.search(r'class="[^"]*\b(btn|chip|tagp)\b', tok))   # ボタンの中では折らない（Chrome は nowrap でも <wbr> で折る）
            if m and (m.group(2).lower() in SKIP or btn) and not tok.endswith("/>"):
                stack.pop() if m.group(1) and stack else stack.append(m.group(2))
            out.append(tok)
        elif not tok or stack or tok.startswith("&") or tok.isspace():
            out.append(tok)
        else:
            out.append(split(tok))
    return "".join(out)


if __name__ == "__main__":
    for s in ["海から10kmずつ、色をぬったら。", "スマホで残りが見える「海の回数券」", "関東で、海からいちばん遠い町は？", "お仕事の話を聞いて、AIに任せられる所を見つけ、しくみを作り、自分たちで回せるまで。",
              "困っていることを、1つだけ教えてください。", "買う・残りを見る・記録する、を1つに。", "まとまっていなくて大丈夫です。通常2〜3営業日以内にお返事します。"]:
        print(split(s).replace("<wbr>", "｜"))
