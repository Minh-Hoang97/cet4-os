"""
CET4-OS 分层词库卡带构建脚本（零外部三方依赖，仅用 Python 标准库）
功能：
  1) 直接运行 `python scripts/build_cet4_vocab.py`：生成内置的精选高频三档词库 JSON 到 data/。
  2) 若本地有完整 4500+ 词表（CSV/TXT，每行格式：word,phonetic,pos,meaning,example,exampleCn 或 word\tmeaning），
     可运行 `python scripts/build_cet4_vocab.py --input your_cet4_4500.csv`，
     脚本会自动去重清洗并按考频切分为 tier1(前35%) / tier2(中35%) / tier3(后30%) 写入 data/！
"""
import argparse
import csv
import json
from pathlib import Path

SEED_TIER1 = [
    ("allocate", "/ˈæləkeɪt/", "v.", "分配；拨出", "Universities should allocate more lab hours to hands-on coding.", "大学应给动手编程分配更多实验课时。"),
    ("sustain", "/səˈsteɪn/", "v.", "维持；支撑", "Small daily goals help learners sustain momentum without burnout.", "每日微目标能帮学习者在不耗尽精力的前提下保持动力。"),
    ("reveal", "/rɪˈviːl/", "v.", "揭示；显示", "Recent surveys reveal a steady shift toward digital reading.", "近期调查揭示了向数字阅读稳步转变的趋势。"),
    ("retain", "/rɪˈteɪn/", "v.", "保留；记住", "Active recall helps students retain vocabulary far longer.", "主动回忆能帮学生把词汇记住得久得多。"),
    ("enhance", "/ɪnˈhæns/", "v.", "提高；增强", "Short outdoor walks can enhance focus before evening study.", "短暂的户外散步能提升晚间学习前的专注度。"),
    ("vital", "/ˈvaɪtl/", "adj.", "至关重要的", "Clear structure is vital when writing a timed CET-4 essay.", "写限时四级作文时，清晰的结构至关重要。"),
    ("consistent", "/kənˈsɪstənt/", "adj.", "持续的；一致的", "Consistent practice beats last-minute cramming every single time.", "持续练习永远胜过临时抱佛脚。"),
    ("tackle", "/ˈtækl/", "v.", "处理；应对", "Start by tackling the easiest questions to build exam confidence.", "先攻克最简单的题来建立考场信心。"),
    ("indicate", "/ˈɪndɪkeɪt/", "v.", "表明；指出", "The findings indicate that practical projects boost interview success.", "调查结果表明，实战项目能提高面试成功率。"),
    ("efficient", "/ɪˈfɪʃnt/", "adj.", "高效的", "Filtering options by part of speech makes banked cloze much more efficient.", "按词性筛选项能让选词填空高效得多。"),
    ("impact", "/ˈɪmpækt/", "n./v.", "影响；冲击", "Sleep quality has a direct impact on listening comprehension.", "睡眠质量对听力理解有直接影响。"),
    ("adapt", "/əˈdæpt/", "v.", "适应；改编", "Graduates must quickly adapt to real workplace tools and workflows.", "毕业生必须迅速适应真实的职场工具和工作流。"),
    ("crucial", "/ˈkruːʃl/", "adj.", "关键的", "Identifying signal words is crucial for long conversation questions.", "识别信号词对长对话题至关重要。"),
    ("promote", "/prəˈməʊt/", "v.", "促进；推广", "Community activities promote a stronger sense of belonging.", "社区活动促进了更强的归属感。"),
    ("access", "/ˈækses/", "n./v.", "获取；使用权", "Offline apps guarantee instant access to notes even without Wi-Fi.", "离线应用保证没网也能秒开笔记。"),
    ("potential", "/pəˈtenʃl/", "n./adj.", "潜力；潜在的", "Renewable energy holds enormous potential for green urban growth.", "可再生能源对城市绿色增长具有巨大潜力。"),
    ("shift", "/ʃɪft/", "n./v.", "转变；转移", "There has been a noticeable shift in how young adults consume news.", "年轻群体获取新闻的方式发生了明显转变。"),
    ("approach", "/əˈprəʊtʃ/", "n./v.", "方法；接近", "A pragmatic approach saves valuable time during final exam week.", "务实的方法能在期末周省下宝贵时间。"),
    ("decline", "/dɪˈklaɪn/", "v./n.", "下降；婉拒", "Attention tends to decline sharply after ninety minutes without rest.", "连续学习九十分钟不休息，注意力往往会急剧下降。"),
    ("contribute", "/kənˈtrɪbjuːt/", "v.", "促成；贡献", "Public services contribute to a tangible sense of well-being.", "公共服务有助于提升实在的幸福感。"),
]

SEED_TIER2 = [
    ("cohesion", "/kəʊˈhiːʒn/", "n.", "凝聚力；衔接", "Traditional festivals strengthen community cohesion across generations.", "传统节庆增强了跨代际的社区凝聚力。"),
    ("deploy", "/dɪˈplɔɪ/", "v.", "部署；调动", "Many cities have deployed low-cost sensors to track air quality.", "许多城市已部署低成本传感器来监测空气质量。"),
    ("indispensable", "/ˌɪndɪˈspensəbl/", "adj.", "必不可少的", "Hands-on debugging is indispensable for computer science majors.", "动手调试对计算机专业学生来说必不可少。"),
    ("tangible", "/ˈtændʒəbl/", "adj.", "切实的；可感知的", "Completing one mini project each week produces tangible progress.", "每周完成一个小项目会带来实实在在的进步。"),
    ("undermine", "/ˌʌndəˈmaɪn/", "v.", "削弱；破坏", "Constant phone notifications seriously undermine deep reading.", "频繁的手机通知会严重破坏深度阅读。"),
    ("facilitate", "/fəˈsɪlɪteɪt/", "v.", "促进；使便利", "Well-organized templates facilitate faster writing under time pressure.", "条理清晰的模板有助于在时间压力下更快成文。"),
    ("adequate", "/ˈædɪkwət/", "adj.", "足够的；适当的", "Adequate preparation turns exam anxiety into calm execution.", "充分的准备能把考试焦虑转化为冷静执行。"),
    ("trigger", "/ˈtrɪɡə(r)/", "v.", "引发；触发", "Too many unopened study folders can trigger decision paralysis.", "太多未打开的学习资料夹会引发决策瘫痪。"),
    ("resilience", "/rɪˈzɪliəns/", "n.", "韧性；抗压能力", "Real engineering tasks build resilience when facing unexpected bugs.", "真实的工程任务能在面对意外报错时培养抗压韧性。"),
    ("momentum", "/məʊˈmentəm/", "n.", "动力；势头", "The digital economy is injecting fresh momentum into traditional sectors.", "数字经济正为传统产业注入新动力。"),
    ("persistent", "/pəˈsɪstənt/", "adj.", "持续的；坚持不懈的", "Funding remains a persistent concern for small neighborhood libraries.", "资金对小型社区图书馆而言仍是持续的难题。"),
    ("prevalent", "/ˈprevələnt/", "adj.", "普遍的；流行的", "Short-form video consumption has become prevalent on university campuses.", "刷短视频在大学校园里已十分普遍。"),
    ("curb", "/kɜːb/", "v.", "抑制；控制", "Deleting distracting games helped him curb late-night procrastination.", "删掉分散注意力的游戏帮他抑制了熬夜拖延。"),
    ("acquire", "/əˈkwaɪə(r)/", "v.", "习得；获得", "Students acquire intuition for grammar by dissecting real sentences.", "学生通过拆解真题长难句来习得语法直觉。"),
    ("narrative", "/ˈnærətɪv/", "n.", "叙述；故事线", "Follow the speaker's main narrative rather than panicking over one word.", "紧跟说话者的主线叙述，别为一个生词慌神。"),
    ("verify", "/ˈverɪfaɪ/", "v.", "核实；验证", "Workshops on how to verify online claims attract packed audiences.", "教人们如何核实网络信息的工坊吸引了爆满的听众。"),
    ("cultivate", "/ˈkʌltɪveɪt/", "v.", "培养；耕作", "Reading widely helps cultivate sharper analytical judgment.", "广泛阅读有助于培养更敏锐的分析判断力。"),
    ("priority", "/praɪˈɒrəti/", "n.", "优先事项", "High-frequency words should always be your top priority.", "高频核心词永远应该是你的最高优先级。"),
    ("stem", "/stem/", "v.", "源于；遏制", "Many reading mistakes stem from misreading negation words.", "许多阅读失分源于看漏了否定词。"),
    ("transition", "/trænˈzɪʃn/", "n.", "转型；过渡", "A green, low-carbon transition requires steady policy support.", "绿色低碳转型需要稳定的政策支持。"),
]

SEED_TIER3 = [
    ("fallacy", "/ˈfæləsi/", "n.", "谬误；错觉", "The collector's fallacy mistakes downloading files for learning.", "收藏家谬误把下载资料误当成了学会知识。"),
    ("paralysis", "/pəˈræləsɪs/", "n.", "瘫痪；停滞", "Overthinking the perfect plan often leads to analysis paralysis.", "过度纠结完美计划往往会导致分析瘫痪。"),
    ("deliberate", "/dɪˈlɪbərət/", "adj.", "刻意的；审慎的", "Only through deliberate practice can scattered rules become speed.", "唯有刻意练习，才能把零散规则化为阅读速度。"),
    ("impulsive", "/ɪmˈpʌlsɪv/", "adj.", "冲动的", "Steady habits outperform impulsive all-night study marathons.", "稳定的习惯胜过一时冲动的通宵突击。"),
    ("coherent", "/kəʊˈhɪərənt/", "adj.", "连贯的；有条理的", "A short walk helps organize scattered thoughts into coherent memory.", "短暂散步有助于把零散思绪整理成连贯记忆。"),
    ("obsolete", "/ˌɒbsəˈliːt/", "adj.", "过时的；淘汰的", "Observers once feared mobile tech would make local libraries obsolete.", "观察人士曾担心移动技术会让社区图书馆过时。"),
    ("curation", "/kjʊəˈreɪʃn/", "n.", "精选；策展", "Human curation grows more valuable amid AI-generated clutter.", "在海量信息杂音中，人工精选变得更有价值。"),
    ("inclusive", "/ɪnˈkluːsɪv/", "adj.", "包容的；普惠的", "Inclusive public facilities allow every resident to participate.", "普惠性公共设施让每位居民都能参与其中。"),
    ("sluggish", "/ˈslʌɡɪʃ/", "adj.", "迟缓的；提不起劲的", "Irregular sleep leaves students feeling sluggish on Monday mornings.", "不规律的作息会让学生周一早晨昏沉乏力。"),
    ("discrepancy", "/dɪˈskrepənsi/", "n.", "差异；不符", "Check for any discrepancy between the option and the original sentence.", "核对选项与原文句子之间是否存在出入。"),
    ("pragmatic", "/præɡˈmætɪk/", "adj.", "务实的；实用的", "Taking a pragmatic reverse-engineered strategy boosts pass rates.", "采用务实的逆向备考策略能有效提升通过率。"),
    ("intangible", "/ɪnˈtændʒəbl/", "adj.", "无形的；非物质的", "Intangible cultural heritage carries deep historical memory.", "非物质文化遗产承载着深厚的历史记忆。"),
    ("vitality", "/vaɪˈtæləti/", "n.", "活力；生机", "Traditional crafts are taking on new vitality in the digital era.", "传统手艺正在数字时代焕发新生机。"),
    ("accompanying", "/əˈkʌmpəniɪŋ/", "adj.", "随附的；伴随的", "The survey findings, with accompanying notes, reveal clear trends.", "调查结果及随附笔记揭示了清晰趋势。"),
    ("invert", "/ɪnˈvɜːt/", "v.", "倒置；颠倒", "Strong learners invert passive reading by testing themselves first.", "高效学习者会反其道而行之，先自测再复盘。"),
    ("irrelevance", "/ɪˈreləvəns/", "n.", "不相关；边缘化", "Libraries reinvented themselves rather than fading into irrelevance.", "图书馆重塑了自身，而没有淡出视野。"),
    ("municipal", "/mjuːˈnɪsɪpl/", "adj.", "市政的", "Tight municipal budgets challenge public cultural spaces.", "收紧的市政预算给公共文化空间带来挑战。"),
    ("misinformation", "/ˌmɪsɪnfəˈmeɪʃn/", "n.", "虚假信息", "Spotting misinformation is a core digital literacy skill.", "识别虚假信息是核心数字素养技能。"),
    ("pathway", "/ˈpɑːθweɪ/", "n.", "路径；通道", "Efficiency gains offer a realistic pathway to sustainable growth.", "效率提升为可持续增长提供了现实路径。"),
    ("outperform", "/ˌaʊtpəˈfɔːm/", "v.", "胜过；表现优于", "Active retrieval consistently outperforms passive rereading.", "主动提取的表现一贯优于被动重读。"),
]


def to_items(rows, tier_key):
    items = []
    for idx, r in enumerate(rows, start=1):
        word, phonetic, pos, meaning, example, example_cn = r
        items.append({
            "id": f"{tier_key}_{idx:04d}",
            "tier": tier_key,
            "word": word.strip(),
            "phonetic": phonetic.strip(),
            "pos": pos.strip(),
            "meaning": meaning.strip(),
            "example": example.strip(),
            "exampleCn": example_cn.strip(),
        })
    return items


def save_tier(out_dir: Path, filename: str, cartridge_id: str, name: str, items):
    payload = {
        "cartridgeId": cartridge_id,
        "name": name,
        "type": "vocab",
        "version": "1.0",
        "items": items,
    }
    out_path = out_dir / filename
    out_path.write_text(json.dumps(payload, ensure_ascii=False, indent=2), encoding="utf-8")
    print(f"[OK] Wrote {out_path.name}: {len(items)} words")


def load_custom_csv(input_path: Path):
    rows = []
    seen = set()
    with input_path.open("r", encoding="utf-8-sig") as f:
        sample = f.read(2048)
        f.seek(0)
        delim = "\t" if "\t" in sample and "," not in sample else ","
        reader = csv.reader(f, delimiter=delim)
        for cols in reader:
            if not cols or not cols[0].strip():
                continue
            w = cols[0].strip()
            if w.lower() in {"word", "english", "单词"}:
                continue
            key = w.lower()
            if key in seen:
                continue
            seen.add(key)
            phonetic = cols[1].strip() if len(cols) > 1 else ""
            pos = cols[2].strip() if len(cols) > 2 else ""
            meaning = cols[3].strip() if len(cols) > 3 else (cols[1].strip() if len(cols) == 2 else "")
            if len(cols) == 2:
                phonetic = ""
            example = cols[4].strip() if len(cols) > 4 else ""
            example_cn = cols[5].strip() if len(cols) > 5 else ""
            rows.append((w, phonetic, pos, meaning, example, example_cn))
    return rows


def main():
    parser = argparse.ArgumentParser(description="Build CET4-OS stratified vocabulary cartridges")
    parser.add_argument("--input", type=str, default="", help="Optional path to full 4500+ CET4 CSV/TSV word list")
    args = parser.parse_args()

    root = Path(__file__).resolve().parent.parent
    out_dir = root / "data"
    out_dir.mkdir(parents=True, exist_ok=True)

    if args.input:
        all_rows = load_custom_csv(Path(args.input))
        n = len(all_rows)
        c1 = max(1, int(n * 0.35))
        c2 = max(c1 + 1, int(n * 0.70))
        t1, t2, t3 = all_rows[:c1], all_rows[c1:c2], all_rows[c2:]
    else:
        t1, t2, t3 = SEED_TIER1, SEED_TIER2, SEED_TIER3

    save_tier(out_dir, "vocab_tier1_core.json", "cet4_vocab_tier1", "第一梯队 · 高频核心词卡带", to_items(t1, "tier1"))
    save_tier(out_dir, "vocab_tier2_high.json", "cet4_vocab_tier2", "第二梯队 · 真题常考词卡带", to_items(t2, "tier2"))
    save_tier(out_dir, "vocab_tier3_sprint.json", "cet4_vocab_tier3", "第三梯队 · 冲刺进阶词卡带", to_items(t3, "tier3"))


if __name__ == "__main__":
    main()
