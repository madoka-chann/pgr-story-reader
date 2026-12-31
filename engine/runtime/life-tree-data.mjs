// The story directory: the canonical 10-region reading order (based on 战双帕弥什剧情小站 + local 7.0.11 Ch.44-45).
// and, after it, every story outside that order (the 番外 realm), so that the directory holds the whole library.
// Each region defines cycle ('一周目' | '二周目'), range, subtitle, accent theme, and ordered chapters.
import { coverUrl } from './life-tree-covers.mjs';
import { getStoryStationMeta } from './story-station-meta.mjs';

export const LIFE_TREE_REGIONS = /* 原文 */ [
  {
    id: 'shengge',
    name: '升格',
    cycle: 1,
    cycleLabel: '一周目',
    range: '主线00-03',
    subtitle: '帕弥什、升格网络与升格者',
    accent: '#49c5f2',
    chapters: [
      { kind: '主线', code: '00', title: '序章', chars: '露西亚、阿尔法', hours: '0.3小时' },
      { kind: '主线', code: '01', title: '涂鸦艺术', chars: '喷涂机械（安东尼）', hours: '0.7小时' },
      { kind: '支线', sub: '间章旧闻', title: '露西亚·红莲：往何处逃离', chars: '露西亚、露娜、修女', hours: '0.2小时' },
      { kind: '主线', code: '02', title: '苦刑之旅', chars: '提法、薇拉、七实、里', hours: '0.6小时' },
      { kind: '支线', sub: '间章旧闻', title: '里·异火：四二一', chars: '莫里安（里）、莫瑞', hours: '0.1小时' },
      { kind: '主线', code: '03', title: '终末展览', chars: '神威、罗兰', hours: '0.4小时' },
    ],
  },
  {
    id: 'ganran',
    name: '感染',
    cycle: 1,
    cycleLabel: '一周目',
    range: '主线04-08',
    subtitle: '是敌人？还是朋友？',
    accent: '#38bdf8',
    chapters: [
      { kind: '主线', code: '04', title: '遗忘黄沙', chars: '渡边、丽芙、艾玛、科波菲尔', hours: '0.4小时' },
      { kind: '支线', sub: '间章旧闻', title: '丽芙·蚀暗：月光下的礼服', chars: '丽芙', hours: '0.2小时' },
      { kind: '主线', code: '05', title: '破碎幻影', chars: '渡边、丽芙', hours: '0.4小时' },
      { kind: '支线', sub: '间章旧闻', title: '渡边·夜刃：利刃下的成长', chars: '渡边、布鲁斯', hours: '0.2小时' },
      { kind: '主线', code: '06', title: '合金浸染', chars: '七实、渡边、神威、修女', hours: '0.5小时' },
      { kind: '支线', sub: '间章旧闻', title: '比安卡·零度：雪岭晚祷', chars: '比安卡、斯诺神父', hours: '0.3小时' },
      { kind: '主线', code: '07', title: '逆元坍塌', chars: '比安卡、卡列尼娜、七实、六八亲', hours: '0.5小时' },
      { kind: '支线', sub: '间章旧闻', title: '卡列尼娜·爆裂：被冰封的心', chars: '卡列尼娜、卡农', hours: '0.1小时' },
      { kind: '主线', code: '08', title: '噬暗', chars: '神威、卡穆', hours: '0.4小时' },
      { kind: '支线', sub: '间章旧闻', title: '神威·重能：血色夕阳', chars: '神威、科亚', hours: '0.2小时' },
      { kind: '支线', sub: '间章旧闻', title: '七实·风暴：吞噬', chars: '七实', hours: '0.1小时' },
      { kind: '支线', sub: '间章旧闻', title: '七实·脉冲：友人', chars: '七实、埃米', hours: '0.3小时' },
      { kind: '挑战', sub: '特殊挑战', title: '黄金之涡', chars: '妮特', hours: '1.7小时', skippable: true },
    ],
  },
  {
    id: 'xuanwo',
    name: '漩涡',
    cycle: 1,
    cycleLabel: '一周目',
    range: '主线09-13',
    subtitle: '多方布局，暗流涌动',
    accent: '#2dd4bf',
    chapters: [
      { kind: '支线', sub: '外篇旧闻', code: 'EX00', title: '极地暗流', chars: '阿尔法、罗塞塔', hours: '0.8小时' },
      { kind: '支线', sub: '间章旧闻', title: '露西亚·深红之渊：蜕变', chars: '阿尔法', hours: '0.4小时' },
      { kind: '主线', code: '09', title: '黑星坠落', chars: '渡边、艾拉、赛琳娜', hours: '1.1小时' },
      { kind: '支线', sub: '间章旧闻', title: '渡边·夙星：陨落陆地之星', chars: '渡边、西里尔', hours: '0.4小时' },
      { kind: '支线', sub: '间章旧闻', title: '艾拉·溢彩：帷幕与画布', chars: '艾拉、赛琳娜', hours: '0.7小时' },
      { kind: '主线', code: '10', title: '永久列车', chars: '比安卡、苏菲亚、贾米拉、欧石兰', hours: '1.1小时' },
      { kind: '支线', sub: '间章旧闻', title: '比安卡·真理：迷途真理', chars: '比安卡、托比、文', hours: '0.6小时' },
      { kind: '支线', sub: '间章旧闻', title: '苏菲亚·银牙：准星所向', chars: '苏菲亚、安德烈、贾米拉', hours: '0.6小时' },
      { kind: '主线', code: '11', title: '九龙夜航', chars: '露西亚、库洛姆、神威、曲', hours: '1.4小时' },
      { kind: '支线', sub: '间章旧闻', title: '库洛姆·弧光：无瑕者', chars: '库洛姆、约翰', hours: '0.4小时' },
      { kind: '主线', code: '12', title: '九龙环城', chars: '露西亚、曲', hours: '2.2小时', recommended: true },
      { kind: '支线', sub: '间章旧闻', title: '露西亚·鸦羽：宝物', chars: '露西亚', hours: '0.6小时' },
      { kind: '支线', sub: '外篇旧闻', code: 'EX01', title: '湛蓝曙日', chars: '昭明', hours: '2.8小时' },
      { kind: '支线', sub: '间章旧闻', title: '薇拉·瑰丽：瓦尔基里', chars: '薇拉', hours: '0.5小时' },
      { kind: '支线', sub: '间章旧闻', title: '卡穆·狂犬：如影随形', chars: '卡穆、毛镇', hours: '0.7小时' },
      { kind: '其他', sub: '活动剧情', title: '晨星剪辑', chars: '昭明', hours: '0.6小时', skippable: true },
      { kind: '其他', sub: '涂装剧情', title: '苍蓝无尽夏', chars: '露西亚', hours: '1.6小时', skippable: true },
      { kind: '支线', sub: '外篇旧闻', code: 'EX02', title: '重返极夜', chars: '罗塞塔、安博莉亚、西蒙、艾蒂尔、七实', hours: '1.8小时' },
      { kind: '支线', sub: '间章旧闻', title: '罗塞塔·凛冽：无垢的祈祷', chars: '罗塞塔、普夫、德雷克', hours: '0.7小时' },
      { kind: '其他', sub: '活动剧情', title: '梦魇挽歌', chars: '安博莉亚', hours: '0.8小时', skippable: true },
      { kind: '其他', sub: '活动剧情', title: '温迪戈', chars: '罗塞塔', hours: '0.6小时', skippable: true },
      { kind: '支线', sub: '外篇旧闻', code: 'EX03', title: '古铭遗章', chars: '常羽、曲、墨鸢、悠悠、太阿', hours: '3小时', recommended: true },
      { kind: '支线', sub: '间章旧闻', title: '常羽·游麟：梦回初', chars: '常羽、槐南', hours: '1小时' },
      { kind: '支线', sub: '间章旧闻', title: '曲·雀翎：帝江', chars: '曲、维里耶（黛）、胤', hours: '0.6小时' },
      { kind: '支线', sub: '间章旧闻', title: '蒲牢·华钟：悠夜蜉蝣', alias: '悠夜浮游', chars: '蒲牢、含英', hours: '1.7小时' },
      { kind: '主线', code: '13', title: '终焉福音', chars: '露娜、加百列、莫瑞、七实、拉弥亚、史莱克、贝拉、若琳', hours: '8.5小时' },
      { kind: '支线', sub: '间章旧闻', title: '露娜·银冕：虚妄的曙光', chars: '露娜、葛林斯、修女', hours: '1小时' },
      { kind: '其他', sub: '联动剧情', title: '寄渊残响', chars: '阿斯科、恩布拉', hours: '1.8小时', skippable: true },
      { kind: '支线', sub: '外篇旧闻', code: 'EX04', title: '咏叹回声', chars: '万事、赛琳娜、汉斯、阿诺德、凡妮莎', hours: '5.5小时', recommended: true },
      { kind: '支线', sub: '间章旧闻', title: '赛琳娜·岚音：繁星谣', chars: '赛琳娜', hours: '1.1小时', recommended: true },
      { kind: '挑战', sub: '多维演绎', title: '宣叙妄响', chars: '赛琳娜', hours: '肉鸽玩法', skippable: true },
      { kind: '支线', sub: '间章旧闻', title: '赛琳娜·幻奏：生花奏', chars: '赛琳娜', hours: '1.9小时' },
      { kind: '支线', sub: '间章旧闻', title: '万事·明觉：静滞长夜', chars: '万事、教授、杰特、神威、汤普森', hours: '1.3小时' },
    ],
  },
  {
    id: 'zaidan',
    name: '灾诞',
    cycle: 1,
    cycleLabel: '一周目',
    range: '主线14-17',
    subtitle: '希望，在灰烬中重生',
    accent: '#60a5fa',
    chapters: [
      { kind: '主线', code: '14', title: '视线囚笼', chars: '库洛姆、加百列、灰唁、阿尔法、冯·内古特', hours: '5.4小时' },
      { kind: '支线', sub: '间章旧闻', title: '库洛姆·荣光：执棋者', chars: '库洛姆、约翰', hours: '0.9小时' },
      { kind: '支线', sub: '外篇旧闻', code: 'EX05', title: '迷境刻痕', chars: '21号、罗兰', hours: '4.7小时' },
      { kind: '支线', sub: '间章旧闻', title: '21号·XXI：白色光谱', chars: '21号、亚哈、薇拉', hours: '1.4小时' },
      { kind: '主线', code: '15', title: '绝海星火', chars: '薇拉、拉斯特丽丝、拉弥亚', hours: '3.4小时', recommended: true },
      { kind: '支线', sub: '间章旧闻', title: '薇拉·绯耀：名为英雄之物', chars: '薇拉、罗伊德', hours: '1.2小时' },
      { kind: '主线', code: '16', title: '永夜胎动', chars: '汉斯、西蒙、凡妮莎、罗兰、扎克、‘胡子’、科德斯', hours: '4.6小时' },
      { kind: '支线', sub: '间章旧闻', title: '罗兰·戏炎：一出好戏', chars: '罗兰、曼达斯提', hours: '2.1小时', recommended: true },
      { kind: '主线', code: '17', title: '湮灭残昼', chars: '丽芙、珊迪、芳汀、珂赛特、史莱克、凡妮莎', hours: '7小时', recommended: true },
      { kind: '支线', sub: '间章旧闻', title: '丽芙·极昼：青鸟', chars: '丽芙、卡莉欧碧、叶列那、亚哈', hours: '1.8小时' },
      { kind: '其他', sub: '涂装剧情', title: '憩梦穹森', chars: '丽芙', hours: '2.2小时', voiced: true, skippable: true },
      { kind: '支线', sub: '浮点纪实', code: 'ER00', title: '游云鲸梦', chars: '蒲牢', hours: '1.3小时', skippable: true },
    ],
  },
  {
    id: 'mingtu',
    name: '命途',
    cycle: 1,
    cycleLabel: '一周目',
    range: '主线18-21',
    subtitle: '逆旋沙漏如瀑，登塔之人横渡',
    accent: '#818cf8',
    chapters: [
      { kind: '主线', code: '18', title: '曙星致意', chars: '七实、哈卡玛', hours: '3小时', recommended: true },
      { kind: '支线', sub: '浮点纪实', code: 'ER01', title: '遥岸方舟', chars: '哈卡玛、光辉行进者、七实', hours: '2.3小时' },
      { kind: '其他', sub: '活动剧情', title: '光辉同行', chars: '光辉行进者', hours: '1.5小时', skippable: true },
      { kind: '主线', code: '19', title: '空晓界限', chars: '卡列尼娜、卡农、露娜', hours: '3.9小时' },
      { kind: '支线', sub: '浮点纪实', code: 'ER02', title: '枯朽为灯', chars: '诺安', hours: '7.1小时', recommended: true },
      { kind: '主线', code: '20', title: '烬海异途', chars: '比安卡、千子、惑砂', hours: '4.2小时' },
      { kind: '挑战', sub: '多维演绎', title: '厄愿潮声', chars: '柯蕾多尔', hours: '肉鸽玩法', skippable: true },
      { kind: '支线', sub: '浮点纪实', code: 'ER03', title: '未语庭言', chars: '邦比娜塔、凡妮莎', hours: '2.5小时' },
      { kind: '主线', code: '21', title: '刻命螺旋', chars: '里、莫瑞', hours: '6小时' },
      { kind: '支线', sub: '本我回廊', title: '阿尔法：临渊择途', chars: '阿尔法、拉弥亚', hours: '0.9小时' },
      { kind: '支线', sub: '本我回廊', title: '渡边：铭刻长路', chars: '渡边', hours: '1.3小时' },
    ],
  },
  {
    id: 'weiyang',
    name: '未央',
    cycle: 1,
    cycleLabel: '一周目',
    range: '主线22-28',
    subtitle: '梦想在黄金时代发芽，火种于反击时代重燃',
    accent: '#38bdf8',
    chapters: [
      { kind: '主线', code: '22', title: '创绘映想', chars: '艾拉、希卡、莱娜、特洛伊、塞万提斯', hours: '7.2小时' },
      { kind: '主线', code: '23', title: '凛桎鸣渊', chars: '阿尔法、露西亚、莉莉丝', hours: '3.5小时' },
      { kind: '支线', sub: '本我回廊', title: '七实：一起来玩吧！', chars: '七实', hours: '1小时' },
      { kind: '其他', sub: '涂装剧情', title: '白梦游弋', chars: '比安卡', hours: '2.2小时', voiced: true, skippable: true },
      { kind: '支线', sub: '浮点纪实', code: 'ER04', title: '浮英枕梦行', chars: '含英、斯布纳、尤利西斯', hours: '3.8小时' },
      { kind: '主线', code: '24', title: '萦森歧路', chars: '21号', hours: '3.8小时' },
      { kind: '支线', sub: '本我回廊', title: '卡列尼娜：心引定航', chars: '卡列尼娜、比安卡、怀斯', hours: '1.3小时' },
      { kind: '支线', sub: '浮点纪实', code: 'ER05', title: '怒逐沉沙', chars: '诺克提、奈捷尔、巴拉德', hours: '3.7小时' },
      { kind: '挑战', sub: '特殊挑战', title: '余尘三重奏', chars: '薇拉、21号、诺克提、‘胡子’', hours: '1.4小时', skippable: true },
      { kind: '主线', code: '25', title: '爝火长明', chars: '亚里莎、莱娜、皮克曼', hours: '3.9小时' },
      { kind: '主线', code: '26', title: '摇篮游行', chars: '拉弥亚、灰鸦指挥官、修特罗尔、诺安、惑砂、灰唁、克希拉', hours: '6.1小时', recommended: true },
      { kind: '支线', sub: '本我回廊', title: '诺安：烛灯刑', chars: '诺安', hours: '1.4小时' },
      { kind: '挑战', sub: '多维演绎', title: '矩阵循生', chars: '洁塔薇', hours: '肉鸽玩法', skippable: true },
      { kind: '其他', sub: '涂装剧情', title: '心映繁景', chars: '卡列尼娜', hours: '2.1小时', voiced: true, skippable: true },
      { kind: '其他', sub: '涂装剧情', title: '长夏散记', chars: '赛琳娜、里、诺安', hours: '2小时', voiced: true, skippable: true },
      { kind: '其他', sub: '联动剧情', title: '镜焰迷城', chars: 'BLACK★ROCK SHOOTER、DEAD MASTER', hours: '2.6小时', skippable: true },
      { kind: '主线', code: '27', title: '碑火筑脊', chars: '渡边、巴拉德、汉斯、妮特、信、特里尔德、粽子', hours: '6.2小时', recommended: true },
      { kind: '主线', code: '28', title: '络勾陈', chars: '曲、舒尔茨、朗道', hours: '11.9小时', recommended: true },
      { kind: '其他', sub: '涂装剧情', title: '御电携鸣', chars: '薇拉、21号、诺克提', hours: '1.6小时', voiced: true, skippable: true },
    ],
  },
  {
    id: 'bihuan',
    name: '闭环',
    cycle: 1,
    cycleLabel: '一周目',
    range: '主线29-33',
    subtitle: '誓焰始终炽烈不灭，只求冲破迷雾暗夜',
    accent: '#22d3ee',
    chapters: [
      { kind: '主线', code: '29', title: '源解信标', chars: '布偶熊、维多利亚、莱昂纳多、柯蕾多尔', hours: '4.4小时' },
      { kind: '主线', code: '30', title: '镜像星尘', chars: '露娜、柯蕾多尔、塞勒涅、0号代行者', hours: '3.4小时' },
      { kind: '其他', sub: '涂装剧情', title: '茕心溯愿', chars: '拉弥亚', hours: '1.7小时', voiced: true, skippable: true },
      { kind: '支线', sub: '浮点纪实', code: 'ER06', title: '幽塔黎光', chars: '布丽姬特、若琳、特洛伊、斯凯奇', hours: '3.7小时' },
      { kind: '支线', sub: '外篇旧闻', code: 'EX07', title: '云梁觅影', chars: '含英、尤利娅、阿列克谢、维罗妮卡', hours: '4.3小时' },
      { kind: '支线', sub: '外篇旧闻', code: 'EX08', title: '暮往长离', chars: '万事、修特罗尔、万绪、梅尔薇、佩洛、喀戎、皮克曼', hours: '8小时', recommended: true },
      { kind: '支线', sub: '浮点纪实', code: 'ER09', title: '晨昏庭影', chars: '八咫、早乙女优华、早乙女丽香', hours: '4.4小时' },
      { kind: '主线', code: '31', title: '剪身成蝶', chars: '露西亚、冯·内古特、柯蕾多尔、卡俄斯', hours: '8.3小时', recommended: true },
      { kind: '其他', sub: '涂装剧情', title: '鸣神叹妙', chars: '阿尔法', hours: '1.2小时', voiced: true, skippable: true },
      { kind: '其他', sub: '涂装剧情', title: '夏令逸闻', chars: '含英、布偶熊、露娜', hours: '2.5小时', voiced: true, skippable: true },
      { kind: '主线', code: '32', title: '遥行循星', chars: '七实', hours: '4.7小时' },
      { kind: '主线', code: '33', title: '锈夜逐光', chars: '伊什梅尔、灰鸦指挥官', hours: '7小时', recommended: true },
      { kind: '支线', sub: '相约纪事', title: '伊什梅尔·幻日：观测者俯瞰', chars: '伊什梅尔', hours: '1.9小时', voiced: true },
      { kind: '其他', sub: '涂装剧情', title: '恋屿千年歌', chars: '露西亚', hours: '3小时', voiced: true, skippable: true },
      { kind: '其他', sub: '涂装剧情', title: '罪妄月华', chars: '露娜', hours: '2小时', voiced: true, skippable: true },
      { kind: '支线', sub: '浮点纪实', code: 'ER10', title: '醉狱谲笼', chars: '莉莉丝、蒙扎诺、冯·内古特、协奏、罗伊德', hours: '6.3小时' },
      { kind: '支线', sub: '相约纪事', title: '莉莉丝·谬影：叛狱者诡梦', chars: '莉莉丝、灰鸦指挥官', hours: '1.4小时', voiced: true },
    ],
  },
  {
    id: 'qilv',
    name: '祈旅',
    cycle: 2,
    cycleLabel: '二周目',
    range: '主线34-36',
    subtitle: '相遇的自然会相遇，诞生的自然会诞生',
    accent: '#f59e0b',
    chapters: [
      { kind: '支线', sub: '相约纪事', title: '赛琳娜·希声：歌咏者之舞', chars: '赛琳娜、灰鸦指挥官', hours: '1.9小时', voiced: true },
      { kind: '主线', code: '34', title: '梦赴光寥之乡', chars: '赛琳娜、依诺·卢娅', hours: '4小时' },
      { kind: '支线', sub: '浮点纪实', code: 'ER11', title: '逐生复始', chars: '洁塔薇、唯', hours: '6.4小时' },
      { kind: '挑战', sub: '多维演绎', title: '寒境曙光', chars: '塔季扬娜', hours: '肉鸽玩法', skippable: true },
      { kind: '支线', sub: '本我回廊', title: '薇拉：极乐净土', chars: '薇拉、小哑巴、喂', hours: '1.9小时' },
      { kind: '支线', sub: '浮点纪实', code: 'ER12', title: '末路燎原', chars: '薇拉、汉尼夫、海恩斯、罗伊德', hours: '9.1小时', recommended: true },
      { kind: '支线', sub: '相约纪事', title: '薇拉·灼惘：寻道者焚骨', chars: '薇拉', hours: '1.9小时', voiced: true },
      { kind: '其他', sub: '联动剧情', title: '幻寂鸣泣曲', chars: '但丁、维吉尔', hours: '1.8小时', skippable: true },
      { kind: '主线', code: '35', title: '覆海离声', chars: '比安卡、千子、冯·内古特', hours: '4.3小时' },
      { kind: '主线', code: '36', title: '溯梦归途', chars: '灰鸦指挥官', hours: '3.5小时', recommended: true },
      { kind: '支线', sub: '相约纪事', title: '比安卡·晖暮：溯光者启颂', chars: '比安卡', hours: '2.2小时', voiced: true },
      { kind: '其他', sub: '涂装剧情', title: '缘纺祈糸', chars: '赛琳娜', hours: '1.7小时', voiced: true, skippable: true },
      { kind: '其他', sub: '涂装剧情', title: '清夏漫迹', chars: '露西亚、洁塔薇', hours: '1.6小时', voiced: true, skippable: true },
      { kind: '挑战', sub: '时宇漫纪', title: '神寂启示录', chars: '涅缇娅、莉莉丝、渡边、薇拉、万事', hours: '待补充', skippable: true },
      { kind: '支线', sub: '浮点纪实', code: 'ER13', title: '织奏序言', chars: '斜奏、莉莉丝、修特罗尔', hours: '4.5小时' },
      { kind: '支线', sub: '浮点纪实', code: 'ER14', title: '理想笼', chars: '维罗妮卡、塞拉、德洛丽丝', hours: '4.3小时' },
      { kind: '支线', sub: '相约纪事', title: '维罗妮卡·铮骨：独行者回响', chars: '维罗妮卡', hours: '3小时', voiced: true },
    ],
  },
  {
    id: 'guihang',
    name: '归航',
    cycle: 2,
    cycleLabel: '二周目',
    range: '主线37-41',
    subtitle: '循光而返，再赴约定之所',
    accent: '#f97316',
    chapters: [
      { kind: '主线', code: '37', title: '眠于厄寐之境', chars: '丽芙、墨利诺厄、艾丝琳', hours: '5.7小时' },
      { kind: '支线', sub: '相约纪事', title: '丽芙·霁梦：铭生者慈怜', chars: '丽芙', hours: '2.1小时', voiced: true },
      { kind: '其他', sub: '涂装剧情', title: '慈悲至观', chars: '伊什梅尔', hours: '3.8小时', voiced: true, skippable: true },
      { kind: '主线', code: '38', title: '推想视限', chars: '布偶熊、莫瓦诺、穆尔、言真', hours: '3.8小时' },
      { kind: '支线', sub: '相约纪事', title: '布偶熊·骇影：解惑者自苦', chars: '布偶熊', hours: '3.7小时', voiced: true },
      { kind: '主线', code: '39', title: '冬冕的凋亡', chars: '罗塞塔、（施工中）', hours: '待补充' },
      { kind: '支线', sub: '相约纪事', title: '罗塞塔·极锋：故去者言别', chars: '罗塞塔', hours: '待补充', voiced: true },
      { kind: '其他', sub: '涂装剧情', title: '寐影帷声', chars: '比安卡', hours: '待补充', voiced: true, skippable: true },
      { kind: '主线', code: '40', title: '更美好的明天', chars: '涅缇娅、（施工中）', hours: '待补充' },
      { kind: '支线', sub: '相约纪事', title: '涅缇娅·亡歌：溯忆者寻乡', chars: '涅缇娅', hours: '待补充', voiced: true },
      { kind: '支线', sub: '浮点纪实', code: 'ER15', title: '烈日将烬', chars: '神威、（施工中）', hours: '待补充' },
      { kind: '支线', sub: '相约纪事', title: '神威·不落日：逐日者复归', chars: '神威', hours: '待补充', voiced: true },
      { kind: '主线', code: '41', title: '长路归航', chars: '阿尔法、（施工中）', hours: '待补充', recommended: true },
      { kind: '支线', sub: '相约纪事', title: '露西亚·逆冕：戴冠者长存', chars: '阿尔法', hours: '待补充', voiced: true },
      { kind: '其他', sub: '涂装剧情', title: '澄愿眷旅', chars: '丽芙', hours: '待补充', voiced: true, skippable: true },
      { kind: '挑战', sub: '时宇漫纪', title: '雾夜镇魂曲', chars: '埃琳娜、阿尔法、神威、涅缇娅、维罗妮卡', hours: '待补充', skippable: true },
      { kind: '支线', sub: '浮点纪实', code: 'ER16', title: '孑念空行', chars: '海伦汀', hours: '待补充' },
      { kind: '支线', sub: '相约纪事', title: '海伦汀·安魂：通晓者难明', chars: '海伦汀', hours: '待补充', voiced: true },
      { kind: '其他', sub: '涂装剧情', title: '汐海寄愿', chars: '赛琳娜、海伦汀、比安卡、布偶熊', hours: '待补充', voiced: true, skippable: true },
    ],
  },
  {
    id: 'huiyang',
    name: '洄洋',
    badge: '开阳',
    cycle: 2,
    cycleLabel: '二周目',
    range: '主线42-45（更新中）',
    subtitle: '潮汐回响，向明日航行',
    accent: '#e98578',
    chapters: [
      { kind: '主线', code: '42', title: '歧海循光', chars: '卡列尼娜、（施工中）', hours: '待补充' },
      { kind: '支线', sub: '相约纪事', title: '卡列尼娜·烬航：浮浪者破幻', chars: '卡列尼娜', hours: '待补充', voiced: true },
      { kind: '主线', code: '43', title: '远信回响', chars: '阿德莱德、（施工中）', hours: '待补充' },
      { kind: '支线', sub: '相约纪事', title: '阿德莱德·破渊：执炬者望海', chars: '阿德莱德', hours: '待补充', voiced: true },
      { kind: '其他', sub: '联动剧情', title: '空滞轮旋之梦', chars: '时崎狂三', hours: '待补充', skippable: true },
      // Local 7.0.11 client release extensions
      { kind: '主线', code: '44', title: '流光抛诸寰宇', chars: '灰鸦小队', hours: '7.0.11', localExtra: true },
      { kind: '主线', code: '45', title: '愿你生于明日', chars: '灰鸦小队', hours: '7.0.11', localExtra: true },
    ],
  },
];

// Stories outside the reading order, by the library's own categories. The last region takes whatever is left.
export const EXTRA_REGIONS = /* 原文 */ [
  { id: 'jieqing', name: '节庆', range: '节日活动', subtitle: '灯火、海风与岁末的约定', categories: ['节日活动剧情'], sub: '节日活动' },
  { id: 'youxi', name: '游戏', range: '活动玩法', subtitle: '棋局、演算与假想的战场', categories: ['活动玩法剧情'], sub: '活动剧情' },
  { id: 'gongyue', name: '公约', range: '边界公约', subtitle: '灾变后的几处前线', categories: ['边界公约'], sub: '边界公约' },
  { id: 'tongxing', name: '同行', range: '调色板战争 · 适配拟合 · 相约纪事', subtitle: '和一个人走一段路', categories: ['调色板战争', '适配拟合', '相约纪事'] },
  { id: 'shili', name: '示例', range: '示例章', subtitle: '没有正式素材时用来试这个网站', categories: ['示例'], sub: '示例' },
  { id: 'canpian', name: '残片', range: '未编目剧本', subtitle: '客户端里还没有归处的剧本', sub: '未编目' },
].map(region => ({ ...region, cycle: 3, cycleLabel: /* 原文 */ '番外' }));

// Chapters, books and people are looked up by their Chinese names, so everything here is built with those. What is shown is put
// into the language of the interface at the very end. `kind`, `sub` and `charList` stay: whoever shows them asks siteText.
const shown = text => globalThis.siteText ? globalThis.siteText(text) : text;
function dress(node) {
  node.own = { title: node.title, shortTitle: node.shortTitle };
  if (!globalThis.PGRText || PGRText.lang === 'zh') return;
  const book = node.book && node.book.category !== '黄金之涡' && PGRText.bookName(node.book.id, PGRText.lang);
  node.title = book ? stripBookPrefix(book) : shown(node.title);
  node.shortTitle = book ? suffixAfterColon(node.title) : shown(node.shortTitle);
  if (node.sub) node.subLabel = shown(node.sub);
  for (const field of ['regionName', 'cycleLabel', 'note']) if (node[field]) node[field] = shown(node[field]);
  for (const part of node.attached) part.label = shown(part.label);
}

function normalize(text) {
  return String(text || '')
    .toLowerCase()
    .replace(/[\s·•:：\-—–_!！?？「」『』（）()]/g, '');
}

function stripBookPrefix(title) {
  return String(title || '').replace(/^(?:EX|ER|H)?\d+\s*/i, '').trim();
}

function suffixAfterColon(title) {
  const idx = Math.max(title.lastIndexOf('：'), title.lastIndexOf(':'));
  return idx >= 0 ? title.slice(idx + 1).trim() : title.trim();
}

// 补充归属分组对应的分区 ID、图标与默认背景（均复用现有图标和背景图，避免 404）。
const PLACEMENT_REGION_META = /* 原文 */ {
  '角色信赖剧情': { id: 'pv-trust', icon: 'users', backdrop: 'tongxing' },
  '本我回廊 · 挑战': { id: 'pv-tower', icon: 'swords', backdrop: 'canpian' },
  '玩法剧场': { id: 'pv-theatre', icon: 'film', backdrop: 'youxi' },
  '肉鸽3.0': { id: 'pv-rogue3', icon: 'layers', backdrop: 'youxi' },
  '探索剧情': { id: 'pv-trpg', icon: 'compass', backdrop: 'canpian' },
  '回归活动': { id: 'pv-return', icon: 'history', backdrop: 'jieqing' },
  '活动玩法': { id: 'pv-event', icon: 'youxi', backdrop: 'youxi' },
  '主线章节标签': { id: 'pv-mainline', icon: 'book', backdrop: 'canpian' },
  '剧情摘要': { id: 'pv-summary', icon: 'list', backdrop: 'canpian' },
};
const KNOWN_REGION_PICTURES = new Set(['xuanwo', 'zaidan', 'mingtu', 'weiyang', 'bihuan', 'qilv', 'guihang', 'huiyang', 'jieqing', 'youxi', 'gongyue', 'tongxing', 'canpian']);
const PLACEMENT_BACKDROPS = Object.fromEntries(Object.values(PLACEMENT_REGION_META).map(m => [m.id, m.backdrop]));
// The game has no picture for the first two regions and shows the third one's.
export const regionPicture = id => ['shengge', 'ganran'].includes(id) ? 'xuanwo' : PLACEMENT_BACKDROPS[id] || (KNOWN_REGION_PICTURES.has(id) ? id : 'canpian');

// Some 相约纪事 have no book of their own. The client opens them from their stage map, and their sections sit in other books.
function sideStories() {
  const side = globalThis.window?.PGRSideExhibitionData, plot = globalThis.window?.PGRPlotExhibitionData;
  return (side?.groups || []).flatMap(group => group.items.filter(item => !item.book).map(item => ({
    item, group: group.name, title: item.title, character: item.character || plot?.characters?.[item.characterId]?.name || '',
    trade: plot?.characters?.[item.characterId]?.trade || '',
    entries: plot?.characters?.[item.characterId]?.stories?.find(story => story.id === item.storyId)?.locations || [],
  }))).filter(story => story.item.stageMap?.variants?.length || story.entries.length);
}
const NONE = { read: 0, ended: 0, confirmed: false, complete: false, total: 0, percent: 0 };

// `statsFn(book, entries)` counts what has been read. `entries` lists the sections of a story without a book.
// Returns the reading order (`regions`, `allNodes`) and the stories outside it (`extraRegions`, `extras`).
export function buildLifeTreeModel(ctxBooks, statsFn) {
  const books = Array.isArray(ctxBooks) ? ctxBooks : [], sides = sideStories();
  const byNormTitle = new Map();
  const byNormShort = new Map();
  const byMainCode = new Map();

  for (const b of books) {
    const raw = b.title || '';
    const short = stripBookPrefix(raw);
    const nRaw = normalize(raw);
    const nShort = normalize(short);
    if (!byNormTitle.has(nRaw)) byNormTitle.set(nRaw, b);
    if (nShort && !byNormShort.has(nShort)) byNormShort.set(nShort, b);
    if (b.category === '主线剧情') {
      const m = raw.match(/^(\d{2})\b/);
      if (m && !byMainCode.has(m[1])) byMainCode.set(m[1], b);
      if (raw.includes('序章') && !byMainCode.has('00')) byMainCode.set('00', b);
    }
  }

  function matchBook(entry) {
    if (entry.kind === '主线' && entry.code && byMainCode.has(entry.code)) {
      return byMainCode.get(entry.code);
    }
    if (entry.title === '黄金之涡') {
      return books.find(b => b.category === '黄金之涡') || null;
    }
    if (entry.alias && byNormShort.has(normalize(entry.alias))) return byNormShort.get(normalize(entry.alias));
    const fullNorm = normalize(entry.title);
    if (byNormTitle.has(fullNorm)) return byNormTitle.get(fullNorm);
    if (byNormShort.has(fullNorm)) return byNormShort.get(fullNorm);

    const sub = suffixAfterColon(entry.title);
    const subNorm = normalize(sub);
    if (subNorm && byNormShort.has(subNorm)) return byNormShort.get(subNorm);
    if (subNorm && byNormTitle.has(subNorm)) return byNormTitle.get(subNorm);

    // Substring fallback for activity/festival/side chapters
    if (subNorm.length >= 2) {
      const found = books.find(b => {
        const bn = normalize(stripBookPrefix(b.title));
        return bn === subNorm || (bn.length >= 3 && (bn.includes(subNorm) || subNorm.includes(bn)));
      });
      if (found) return found;
    }
    return null;
  }

  const finish = (node, book, story) => {
    const st = book || story ? statsFn(book, story?.entries) : NONE;
    return Object.assign(node, { book: book || null, bookId: book?.id || null, item: story?.item || null, entries: story?.entries || null, available: Boolean(book || story), stats: st,
      status: st.complete ? 'complete' : st.read > 0 ? 'reading' : 'unread', attached: [] });
  };

  let globalOrder = 0;
  const allNodes = [];
  const regions = LIFE_TREE_REGIONS.map((region, regionIndex) => {
    const nodes = region.chapters.map((ch, localIndex) => {
      globalOrder += 1;
      const book = matchBook(ch);
      const name = normalize(suffixAfterColon(ch.title)), story = book ? null : sides.find(side => normalize(side.title) === name);
      if (story) story.used = true;
      const shortTitle = suffixAfterColon(ch.title);
      const stationMeta = getStoryStationMeta(ch.title) || getStoryStationMeta(shortTitle) || getStoryStationMeta(ch.alias);
      const charList = ch.chars
        ? ch.chars.split(/[、,，]/).map(s => s.replace(/\.{2,}$|…+$/g, '').trim()).filter(Boolean)
        : [];
      const isMain = ch.kind === '主线';
      const node = finish({
        id: `${region.id}-${localIndex + 1}`,
        globalOrder,
        regionIndex,
        regionId: region.id,
        regionName: region.name,
        cycle: region.cycle,
        cycleLabel: region.cycleLabel,
        localIndex,
        localOrder: localIndex + 1,
        ...ch,
        isMain,
        shortTitle,
        charList,
        wordCount: stationMeta?.wordCount || '',
        readTime: stationMeta?.readTime || ch.hours || '',
        videosBefore: stationMeta?.videosBefore || [],
        videosAfter: stationMeta?.videosAfter || [],
        tips: stationMeta?.tips || [],
        // The Golden Vortex is one chapter in the order but four books in the library.
        bookIds: !book ? [] : book.category === '黄金之涡' ? books.filter(b => b.category === book.category).map(b => b.id) : [book.id],
      }, book, story);
      allNodes.push(node);
      return node;
    });

    return { ...region, index: regionIndex, nodes };
  });

  // Hidden stories and recovered scripts belong to a chapter. They open from it instead of taking a place of their own.
  const placed = new Set(allNodes.flatMap(node => node.bookIds)), byTitle = new Map(allNodes.map(node => [normalize(node.title), node]));
  const attach = (node, book, label) => { if (node) { node.attached.push({ book, label, stats: statsFn(book) }); placed.add(book.id); } };
  for (const book of books) {
    if (placed.has(book.id)) continue;
    if (/隐藏/.test(book.category)) attach(byTitle.get(normalize(stripBookPrefix(book.title))), book, /* 原文 */ '隐藏剧情');
    else if (/^关卡补录 · 主线/.test(book.category)) attach(allNodes[0], book, `旧版序章 ${allNodes[0].attached.length + 1}`);
    else if (/^关卡补录 · 联动/.test(book.category)) attach(byTitle.get(normalize('寄渊残响')), book, suffixAfterColon(book.title));
  }

  const extras = [], rest = books.filter(book => !placed.has(book.id));
  const extraRegions = [];
  const pushExtraRegion = (region, buildNodes) => {
    const regionIndex = regions.length + extraRegions.length;
    const add = (fields, book, story) => {
      const node = finish({ cycle: 3, cycleLabel: region.cycleLabel, regionId: region.id, regionName: region.name, regionIndex, extra: true, kind: '番外', isMain: false,
        charList: [], wordCount: '', readTime: '', videosBefore: [], videosAfter: [], tips: [], bookIds: book ? [book.id] : [], ...fields }, book, story);
      node.id = `${region.id}-${book?.id || story.item.id}`; node.shortTitle = suffixAfterColon(node.title); node.globalOrder = extras.push(node);
      return node;
    };
    const nodes = buildNodes(add);
    if (nodes.length) extraRegions.push({ ...region, index: regionIndex, nodes });
  };

  for (const region of EXTRA_REGIONS) {
    const own = rest.filter(book => region.categories ? region.categories.includes(book.category) : !EXTRA_REGIONS.some(other => other.categories?.includes(book.category)));
    if (region.categories) {
      pushExtraRegion(region, add => {
        const nodes = own.map(book => add({ title: stripBookPrefix(book.title), sub: region.sub || book.category }, book));
        for (const story of sides) if (!story.used && region.categories.includes(story.group)) nodes.push(add({ title: `${[story.character, story.trade].filter(Boolean).join('·')}：${story.title}`, sub: story.group, charList: [story.character].filter(Boolean) }, null, story));
        return nodes;
      });
      continue;
    }
    // 残片区：按游戏数据表反查出的真实归属（placementViews）拆成独立分类分区，底层仍保留原 book/chapter ID 兼容旧书签；
    // 只有真正查无归属的脚本才留在最后的“残片（未编目剧本）”分区。
    const bookById = new Map(own.map(b => [b.id, b]));
    const identified = new Set();
    const placementViews = globalThis.window?.PGRCatalog?.placementViews || [];
    const grouped = new Map();
    let pvIndex = 0;
    for (const view of placementViews) {
      const entries = (view.entries || [])
        .map(ref => ({ book: ref.book, section: ref.chapter, movie: ref.movie, title: ref.title }))
        .filter(e => bookById.get(e.book)?.chapters.some(c => c.id === e.section));
      if (!entries.length) continue;
      for (const e of entries) identified.add(e.movie);
      const list = grouped.get(view.group) || [];
      list.push({ view, entries, id: `pv-${++pvIndex}` });
      grouped.set(view.group, list);
    }
    let dynIndex = 0;
    for (const [group, items] of grouped.entries()) {
      const meta = PLACEMENT_REGION_META[group] || { id: `pv-group-${++dynIndex}`, icon: 'canpian', backdrop: 'canpian' };
      const pvRegion = { id: meta.id, icon: meta.icon, name: group, range: group, subtitle: '', sub: group, cycle: 3, cycleLabel: region.cycleLabel };
      pushExtraRegion(pvRegion, add => items.map(({ view, entries, id }) => {
        const firstChar = group === '角色信赖剧情' ? String(view.title || '').split('·')[0] : '';
        return add({
          title: view.title,
          sub: group,
          chars: firstChar,
          charList: firstChar ? [firstChar] : [],
        }, null, { item: { id }, entries });
      }));
    }
    // 编号按全部残片书的次序算，和 site-text.js 里 name() 一致，认出归属的跳号，不重排。
    pushExtraRegion(region, add => {
      const nodes = [];
      for (const [n, book] of own.entries()) {
        const remaining = book.chapters.filter(c => !identified.has(c.movie));
        if (!remaining.length) continue;
        const title = `未编目 ${String(n + 1).padStart(2, '0')}`;
        if (remaining.length === book.chapters.length) {
          nodes.push(add({ title, sub: region.sub, note: book.title }, book));
        } else {
          const entries = remaining.map(c => ({ book: book.id, section: c.id, movie: c.movie, title: c.title }));
          nodes.push(add({ title, sub: region.sub, note: book.title }, null, { item: { id: `uncat-${book.id}` }, entries }));
        }
      }
      return nodes;
    });
  }

  for (const node of [...allNodes, ...extras]) dress(node);
  for (const region of [...regions, ...extraRegions]) for (const field of ['name', 'cycleLabel', 'range', 'subtitle', 'badge']) if (region[field]) region[field] = shown(region[field]);
  return { regions, allNodes, extraRegions, extras };
}

// 角色立绘的卡片裁成 16:9 的横版（用户 2026-12-30 选的）。`top`、`high` 是露出来的那一条在原图高度里的位置，
// 网页里的卡片用 game-directory.css 的 .lt-portrait，立体场景里的用这两个数。
export const PORTRAIT = { ratio: 16 / 9, top: .0565, high: .4035 };

export function attachGameCovers(allNodes, artUrlFn) {
  const byBook = new Map();
  const byNormTitle = new Map();
  const byCharName = new Map();
  const portraitFiles = new Set();
  const emblemByBook = new Map();

  const addBook = (bookId, file) => {
    if (bookId && file && !byBook.has(bookId)) byBook.set(bookId, file);
  };
  const addTitle = (title, file) => {
    const k = normalize(stripBookPrefix(title));
    if (k && file && !byNormTitle.has(k)) byNormTitle.set(k, file);
    const sub = normalize(suffixAfterColon(title));
    if (sub && file && !byNormTitle.has(sub)) byNormTitle.set(sub, file);
  };

  // 1. Mainline cards (PGRGameDirectoryData)
  for (const mod of window.PGRGameDirectoryData || []) {
    for (const c of mod.cards || []) {
      const art = c.art || c.cover || c.banner;
      if (art) {
        addBook(c.book, art);
        addTitle(c.title, art);
      }
      if (c.book && c.emblem && !emblemByBook.has(c.book)) {
        emblemByBook.set(c.book, c.emblem);
      }
    }
  }

  // 2. Side & activity exhibitions (PGRSideExhibitionData)
  const side = window.PGRSideExhibitionData;
  if (side) {
    for (const g of side.groups || []) {
      for (const item of g.items || []) {
        const art = item.banner || item.art || item.cover || item.image || item.icon || item.stageMap?.variants?.[0]?.background;
        if (art) {
          addBook(item.book, art);
          addTitle(item.title || item.name, art);
        }
      }
    }
    for (const mapObj of [side.bookMaps, side.trustMaps]) {
      if (!mapObj) continue;
      for (const [k, item] of Object.entries(mapObj)) {
        const art = item?.banner || item?.art || item?.cover || item?.icon;
        if (art) {
          addBook(item.book || k, art);
          addTitle(item.title || item.name, art);
        }
      }
    }
  }

  // 3. Role / character stories (PGRPlotExhibitionData)
  const plot = window.PGRPlotExhibitionData;
  if (plot) {
    const chars = plot.characters || {};
    for (const ch of Object.values(chars)) {
      if (ch?.portrait) portraitFiles.add(ch.portrait);
      const portrait = ch?.portrait || ch?.head || ch?.avatar || ch?.cover || ch?.art || ch?.icon;
      if (portrait && ch?.name) {
        // 先按“角色名·机体名”（如 露西亚·黎明）精确索引，避免同角色多机体共用一张立绘
        if (ch.trade) {
          const full = normalize(`${ch.name}·${ch.trade}`);
          if (full && !byCharName.has(full)) byCharName.set(full, portrait);
        }
        const n = normalize(ch.name);
        if (!byCharName.has(n)) byCharName.set(n, portrait);
      }
      for (const st of ch?.stories || []) {
        const art = st.banner || st.art || st.cover || st.icon || portrait;
        if (art) {
          addBook(st.book, art);
          addTitle(st.title || st.name, art);
        }
      }
    }
    for (const role of plot.roles || []) {
      const firstChar = (role.characters || []).map(id => chars[id]).find(Boolean);
      const portrait = firstChar?.portrait || firstChar?.head || firstChar?.avatar || firstChar?.cover || firstChar?.icon;
      if (portrait && role.name) {
        const n = normalize(role.name);
        if (!byCharName.has(n)) byCharName.set(n, portrait);
      }
    }
  }

  // 4. Stage directory fallback (PGRStageDirectoryData)
  const stages = window.PGRStageDirectoryData;
  if (stages) {
    for (const [bookId, data] of Object.entries(stages)) {
      if (byBook.has(bookId)) continue;
      const v = data?.variants?.[0];
      const art = v?.stages?.find(s => s.banner || s.icon)?.banner
        || v?.stages?.find(s => s.icon)?.icon
        || v?.backgrounds?.[0];
      if (art) addBook(bookId, art);
    }
  }

  for (const node of allNodes) {
    let file = node.item?.art || (node.bookId && byBook.get(node.bookId))
      || byNormTitle.get(normalize((node.own || node).title))
      || byNormTitle.get(normalize((node.own || node).shortTitle));

    if (!file && (node.own || node).title) {
      // 角色信赖剧情标题为“角色·机体”，先按完整机体名精确匹配对应立绘
      file = byCharName.get(normalize((node.own || node).title));
    }
    if (!file && node.chars) {
      const firstChar = node.chars.split(/[、,，\s（(]/)[0];
      const cn = normalize(firstChar);
      if (cn) {
        file = byCharName.get(cn);
        if (!file) {
          for (const [k, v] of byCharName.entries()) {
            if (k.includes(cn) || cn.includes(k)) { file = v; break; }
          }
        }
      }
    }
    // Character icons are no covers. Those chapters show a scene of their own when the deployment has it.
    node.coverFile = file || null;
    node.plainCover = file ? artUrlFn(file) : null;
    const firstEntryBook = node.entries?.[0]?.book;
    const wideCover = coverUrl(node.bookId);
    node.bannerUrl = wideCover || (firstEntryBook && coverUrl(firstEntryBook)) || null;
    node.coverUrl = wideCover || node.plainCover || (firstEntryBook && coverUrl(firstEntryBook)) || null;
    // 客户端把角色立绘压成正方形存着，不能照文件的比例显示。
    node.isPortraitCover = !wideCover && Boolean(file && portraitFiles.has(file));
    const emb = node.bookId ? emblemByBook.get(node.bookId) : null;
    node.emblemUrl = emb ? artUrlFn(emb) : null;
  }
}

// The chapters that fit what the reader typed: [rank, chapter]. Chapter number first, then title, then people and
// region. Equal matches keep reading order.
export function findChapters(nodes, words) {
  const q = words.trim().toLowerCase(), has = value => String(value || '').toLowerCase().includes(q), code = node => String(node.code || '').toLowerCase();
  const rank = node => code(node) === q ? 0 : code(node).startsWith(q) ? 1 : has(node.code ? `${node.code} ${node.shortTitle}` : node.shortTitle) || has(node.title) || has(node.own?.title) ? 2 + (node.extra ? .5 : 0) : has(node.chars) || has(node.sub) || has(node.subLabel) || has(node.regionName) || node.charList?.some(name => has(shown(name))) ? 3 : 4;
  return q ? nodes.map(node => [rank(node), node]).filter(([r]) => r < 4).sort((a, b) => a[0] - b[0]) : [];
}

// `last`: the chapter read last. A reader who left out side stories goes on from there, not back to the first gap.
export function findNextRecommendedNode(allNodes, last) {
  const pool = allNodes.filter(n => n.available);
  if (!pool.length) return allNodes.find(n => n.available) || allNodes[0] || null;
  const at = allNodes.indexOf(last), onward = at >= 0 && pool.find(n => allNodes.indexOf(n) >= at && n.status !== 'complete');
  if (onward) return onward;
  // 1. If the reader has an in-progress chapter, continue it first.
  const inProgress = pool.find(n => n.status === 'reading');
  if (inProgress) return inProgress;
  // 2. Otherwise find the very first unread chapter.
  const firstUnread = pool.find(n => n.status === 'unread');
  if (firstUnread) return firstUnread;
  // 3. All completed -> stay where the reader was.
  return pool.includes(last) ? last : pool[pool.length - 1];
}
