// Wide covers for chapters whose only picture in the client's directory is a character icon or nothing at all.
// Each one is a scene from the chapter's own story. They are encoded into the private
// `life-tree-assets` folder as cover-<book>.webp. Without that file the card keeps the client's picture.
export const COVER_ROOT = 'Assets/Product/Texture/Image/';
export const COVERS = {
  'pgr-5001': 'BgStory/BgStory26.jpg', // 黄金之涡
  'pgr-6015': 'BgStory/Bgstory192.png', // 晨星剪辑
  'pgr-6026': 'BgStory/Bgstory390.jpg', // 苍蓝无尽夏
  'pgr-6020': 'BgStory/Bgstory89.png', // 梦魇挽歌
  'pgr-6501': 'BgStory/Bgstory85.png', // 温迪戈
  'pgr-10001': 'BgStory/Bgstory306.png', // 寄渊残响
  'pgr-6031': 'BgCg/Cg3001_05.jpg', // 憩梦穹森
  'pgr-6101': 'BgStory/BgStory566.jpg', // 光辉同行
  'pgr-6035': 'BgCg/Cg3401_16.jpg', // 白梦游弋
  'pgr-6103': 'BgStory/Bgstory338.jpg', // 余尘三重奏
  'pgr-6037': 'BgCg/Cg3901_30.jpg', // 心映繁景
  'pgr-6107': 'BgCg/Cg3901_49.jpg', // 长夏散记
  'pgr-10002': 'BgCg/Cg4001_03.jpg', // 镜焰迷城
  'pgr-6110': 'BgStory/BgStory722.jpg', // 御电携鸣
  'pgr-6039': 'BgCg/Cg4401_18.jpg', // 茕心溯愿
  'pgr-6040': 'BgCg/Cg4801_43.jpg', // 鸣神叹妙
  'pgr-6112': 'BgCg/Cg3501_06.jpg', // 夏令逸闻
  'pgr-6043': 'BgCg/Cg5301_04.jpg', // 恋屿千年歌
  'pgr-6042': 'BgCg/Cg5101_10.jpg', // 罪妄月华
  'pgr-10003': 'BgCg/Cg5601_9.jpg', // 幻寂鸣泣曲
  'pgr-6045': 'BgStory/BgStory1289.jpg', // 缘纺祈糸
  'pgr-6044': 'BgCg/Cg5701_18.jpg', // 清夏漫迹
  'pgr-6047': 'BgCg/Cg6001_14.jpg', // 慈悲至观
  'pgr-6048': 'BgStory/BgStory1385.jpg', // 寐影帷声
  'pgr-6049': 'BgStory/BgStory1468.jpg', // 澄愿眷旅
  'pgr-6050': 'BgCg/Cg6701_2.jpg', // 汐海寄愿
  'pgr-10004': 'BgStory/BgStory1034.jpg', // 空滞轮旋之梦
  'pgr-1045': 'BgCg/Cg7001_6.jpg', // 愿你生于明日
  'pgr-7001': 'BgStory/Bgstory91.png', // 基亚兰塔港
  'pgr-7002': 'BgStory/Bgstory160.png', // 琉璃顶
  'pgr-7003': 'BgStory/Bgstory94.png', // 夜崎新生地
  'pgr-7004': 'BgStory/BgStory81.jpg', // 湾岸堡
  'pgr-7005': 'BgStory/BgStory19.jpg', // 林南道
  'pgr-7006': 'BgStory/BgStory76.jpg', // K-44防线
  'pgr-7007': 'BgStory/BgStory80.jpg', // 阿基里斯
  'pgr-7008': 'BgStory/Bgstory92.png', // 野滨岬空军基地
  'pgr-6003': 'BgStory/Bgstory126.png', // 永驰王座
  'pgr-6013': 'BgStory/Bgstory184.png', // 夏日戏话
  'pgr-6009': 'BgStory/BgStory45.jpg', // 合众战局
  'pgr-6019': 'BgStory/Bgstory217.png', // 虚像地平线
  'pgr-6801': 'BgStory/Bgstory132.png', // 基伽勒档案
  'pgr-6601': 'BgStory/Bgstory4.jpg', // 空想环廊
  'pgr-6701': 'BgStory/BgStory16.jpg', // 飒棋战阵
  'pgr-6301': 'BgStory/BgStory46.jpg', // 巴别塔
  'pgr-6100': 'BgStory/Bgstory459.jpg', // 夕语论星
  'pgr-6008': 'BgStory/BgStory36.jpg', // 长庚行路
  'pgr-6012': 'BgStory/Bgstory196.png', // 执行者传说·GR
  'pgr-6502': 'BgStory/BgStory61.jpg', // 托罗之书
  'pgr-6102': 'BgStory/BgStory730.jpg', // 云雀歌未眠
  'pgr-6104': 'BgStory/BgStory673.jpg', // 秩序的逆转
  'pgr-6105': 'BgStory/Bgstory147.png', // 全境特遣:沙盘拟算
  'pgr-6106': 'BgStory/Bgstory391.jpg', // 深海遗歌
  'pgr-6108': 'BgStory/Bgstory243.png', // 游辰牵星
  'pgr-6109': 'BgStory/Bgstory528.jpg', // 箱庭棋域
  'pgr-6111': 'BgStory/BgStory720.jpg', // 蒲牢大冒险
  'pgr-6113': 'BgStory/BgStory716.jpg', // 鹊巧祈星
  'pgr-6114': 'BgStory/BgStory1052.jpg', // 花见游园
  'pgr-6115': 'BgCg/Cg5001_18.jpg', // 寰维逐星
  'pgr-6116': 'BgStory/Bgstory125.png', // 异构阵线·绝境先锋
  'pgr-6117': 'BgCg/Cg4301_10.jpg', // 拟论区行动
  'pgr-6118': 'BgStory/Bgstory609.jpg', // 恋谱绘奏
  'pgr-6119': 'BgCg/Cg5301_03.jpg', // 摘星叙语
  'pgr-6120': 'BgStory/BgStory1403.jpg', // 瞬时恋语
  'pgr-6121': 'BgStory/BgStory557.jpg', // 夕韵暇光
  'pgr-6122': 'BgStory/BgStory748.jpg', // 回路演算
  'pgr-6001': 'BgStory/Bgstory106.png', // 圣诞奇妙夜
  'pgr-6021': 'BgStory/Bgstory154.png', // 圣夜与星海之间
  'pgr-6022': 'BgStory/Bgstory6.jpg', // 拂旧迎新
  'pgr-6023': 'BgStory/Bgstory310.png', // 楹联曰韵
  'pgr-6024': 'BgStory/Bgstory309.png', // 岁辞候福
  'pgr-6011': 'BgStory/BgStory71.jpg', // 未遗忘的节日
  'pgr-6004': 'BgStory/Bgstory62.jpg', // 四月舱中鱼
  'pgr-6025': 'BgStory/Bgstory260.png', // 异境漫游记
  'pgr-6016': 'BgStory/Bgstory157.png', // 兰夜琢月
  'pgr-6017': 'BgStory/BgStory79.jpg', // 道长争夺战
  'pgr-6027': 'BgCg/Cg2401_1.jpg', // 指挥官的专属日
  'pgr-6033': 'BgCg/Cg3201_20.jpg', // 无忧无虑大作战
  'pgr-6038': 'BgCg/Cg4201_17.jpg', // 命中注定的惊喜日
  'pgr-6041': 'BgStory/BgStory551.jpg', // 时光悄许的心语
  'pgr-6046': 'BgStory/BgStory1216.jpg', // 致独一无二的你
  'pgr-6051': 'BgStory/Bgstory368.png', // 与你共度的岁暮
  'pgr-12001': 'BgStory/Bgstory3.jpg', // 庭霓
  'pgr-12002': 'BgStory/Bgstory229.png', // 霜誓
  'pgr-16001': 'BgStory/BgStory670.jpg', // 与薇拉同行
  'pgr-16002': 'BgStory/BgStory669.jpg', // 与里同行
  'pgr-16003': 'BgStory/BgStory667.jpg', // 与艾拉同行
  'pgr-16004': 'BgStory/Bgstory211.png', // 与卡列同行
  'pgr-16005': 'BgStory/Bgstory542.jpg', // 未来序曲
  'stg-231': 'BgStory/Bgstory304.png', // Ⅳ：世界崩塌
  'extra-232': 'BgStory/BgStory571.jpg', // 00101 — CS90004BA
  'extra-233': 'BgStory/BgStory15.jpg', // CS90005BA — HG10204BS
  'extra-234': 'BgStory/BgStory30.jpg', // HG10205BA — HG10506BS
  'extra-235': 'BgStory/BgStory14.png', // HG10601BA — HG11202BA
  'extra-236': 'BgStory/Bgstory9.jpg', // HG11203BA — HG12102BA
  'extra-237': 'BgStory/Bgstory308.png', // HG12103BA — HG13003BA
  'extra-238': 'BgStory/Bgstory419.jpg', // HG13004BA — HG13804BA
  'extra-239': 'BgCg/Cg3801_10.jpg', // HG13805BA — HG14606BA
  'extra-240': 'BgCg/Cg4701_10.jpg', // HG14701BA — HG17004BB
  'extra-241': 'BgStory/Bgstory261.png', // JD01601BA — JS00307BA
  'extra-242': 'BgStory/BgStory717.jpg', // JS00308BA — ZX01616BE
  'extra-243': 'BgStory/Bgstory282.png', // ZX01616BF — ZX02409BC
  'extra-244': 'BgStory/Bgstory531.jpg', // ZX02409BD — ZX06711BA
  'extra-245': 'BgStory/BgStory754.jpg', // HD02203BA — HG16103EA
  'extra-246': 'BgCg/Cg2601_11.jpg', // HG16104BA — HG16802BA
  'extra-247': 'BgStory/Bgstory561.png', // HG16803BA — ZX91653BA
  'pgr-6052': 'BgCg/Cg7001_5.jpg', // 一剑祇心
  'native-drama-unplaced': 'BgStory/BgStory1390.jpg', // 未编目剧本（客户端提取测试）
};
export const coverUrl = bookId => COVERS[bookId] ? `/api/v1/lifetree-assets/cover-${bookId}.webp` : null;

// Pictures behind the regions outside the reading order. The client has none for them.
export const BACKDROPS = {
  jieqing: COVERS['pgr-6016'], youxi: COVERS['pgr-6100'], gongyue: COVERS['pgr-7006'], tongxing: COVERS['pgr-12001'], canpian: COVERS['native-drama-unplaced'],
};
