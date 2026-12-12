// Tạo dữ liệu CommunityDragon thu nhỏ để chạy thử offline (chỉ dùng khi phát triển)
import fs from 'node:fs';
const C = [
  ['Xayah',1,['Thần Rừng','Tiên Linh','Liên Kích']],['Ornn',1,['Thần Rừng','Vệ Quân']],['RekSai',1,['Gai Đen','Đấu Sĩ'],"Rek'Sai"],
  ['Veigar',1,['Gai Đen','Tinh Nghịch','Thuật Sư']],['Yorick',1,['Hoa Linh','Dũng Sĩ','Triệu Hồi']],['Rakan',1,['Tiên Linh','Dũng Sĩ','Tiên Phong']],
  ['Kobuko',1,['Tinh Nghịch','Đấu Sĩ']],['Varus',1,['Hỏa Ngục','Liên Kích']],['Leona',1,['Mặt Trời','Vệ Quân']],['Karma',1,['Hoa Linh','Thuật Sư']],
  ['Camille',1,['Tiên Hắc Ám','Tàn Phá']],['Yunara',2,['Hoa Linh','Đao Phủ']],['Elise',2,['Tiên Hắc Ám','Tiên Phong']],['Caitlyn',2,['Tiên Hắc Ám','Thợ Săn']],
  ['Teemo',2,['Tinh Nghịch','Thuật Sĩ']],['Kayle',2,['Mặt Trời','Liên Kích']],['Sejuani',2,['Mặt Trời','Dũng Sĩ']],['Alistar',2,['Thần Rừng','Đấu Sĩ']],
  ['LeBlanc',2,['Thần Rừng','Thuật Sư']],['Shen',2,['Hỏa Ngục','Vệ Quân']],['Warwick',2,['Gai Đen','Tàn Phá']],['Hecarim',3,['Thần Rừng','Tiên Phong']],
  ['Azir',3,['Gai Đen','Đao Phủ','Triệu Hồi']],['Cassiopeia',3,['Tiên Hắc Ám','Thuật Sư']],['Rammus',3,['Tinh Nghịch','Vệ Quân']],
  ['Tristana',3,['Tiên Linh','Tinh Nghịch','Thợ Săn']],['Vi',3,['Nguyên Sinh','Dũng Sĩ']],['Diana',3,['Mặt Trăng','Tàn Phá','Tiên Phong']],
  ['MasterYi',3,['Hoa Linh','Thích Ứng'],'Master Yi'],['Ezreal',4,['Thần Rừng','Đao Phủ']],['Malphite',4,['Gai Đen','Cự Thạch']],['Sett',4,['Hoa Linh','Đấu Sĩ']],
  ['Ahri',4,['Hoa Linh','Thuật Sư']],['Morgana',4,['Tiên Hắc Ám','Thuật Sĩ']],['Lillia',4,['Tiên Linh','Vệ Quân']],['Sivir',4,['Nguyên Sinh','Thợ Săn']],
  ['Amumu',4,['Hỏa Ngục','Dũng Sĩ']],['Aphelios',4,['Mặt Trăng','Liên Kích']],['Maokai',5,['Cổ Thụ','Dũng Sĩ']],['Ashe',5,['Hoa Linh','Thợ Săn']],
  ['Kennen',5,['Hỏa Ngục','Đao Phủ']],['Gnar',5,['Thần Rừng','Tinh Nghịch','Đấu Sĩ']],['Alune',5,['Hòa Hợp','Mặt Trăng','Thuật Sư']],['Taric',5,['Lục Bảo','Tiên Phong']],
];
const T = [
  ['Elderwood','Thần Rừng',[[3,1],[5,3],[7,5]]],['Slayer','Tàn Phá',[[2,1],[4,3],[6,5]]],['Sprykin','Tinh Nghịch',[[3,1],[5,3],[7,5]]],
  ['Adaptor','Thích Ứng',[[2,1],[3,3],[4,5]]],['Coven','Tiên Hắc Ám',[[3,1],[4,3],[5,3]]],['Hunter','Thợ Săn',[[2,1],[3,3],[5,5]]],
  ['Maokai_UniqueTrait','Cổ Thụ',[[1,4]]],['Battlemage','Cự Thạch',[[1,4]]],['Primal','Nguyên Sinh',[[2,1],[4,5]]],
  ['Invoker','Thuật Sĩ',[[2,1],[3,3],[5,5]]],['Rapidfire','Liên Kích',[[2,1],[3,3],[5,5]]],['Juggernaut','Dũng Sĩ',[[2,1],[4,3],[6,5]]],
  ['Inferno','Hỏa Ngục',[[2,1],[3,3],[5,5]]],['AluneUniqueTrait','Hòa Hợp',[[1,4]]],['Vanguard','Tiên Phong',[[2,1],[4,3],[6,5]]],
  ['Brawler','Đấu Sĩ',[[2,1],[4,3],[6,5]]],['Blackthorn','Gai Đen',[[2,1],[4,3],[6,5]]],['Executioner','Đao Phủ',[[2,1],[3,3],[4,5]]],
  ['Fae','Tiên Linh',[[2,1],[4,5]]],['Lunar','Mặt Trăng',[[2,1],[3,3],[5,5]]],['Defender','Vệ Quân',[[2,1],[4,3],[6,5]]],
  ['Spellweaver','Thuật Sư',[[2,1],[4,3],[6,5]]],['Summoner','Triệu Hồi',[[2,1],[3,5]]],['Blossom','Hoa Linh',[[3,1],[5,3],[7,5]]],
  ['Solar','Mặt Trời',[[3,5]]],['Emerald','Lục Bảo',[[1,4]]],
];
const IT = [['InfinityEdge','Vô Cực Kiếm'],['RabadonsDeathcap','Mũ Phù Thủy Rabadon'],['JeweledGauntlet','Găng Bảo Thạch'],['SpearOfShojin','Ngọn Giáo Shojin'],
  ['GuinsoosRageblade','Cuồng Đao Guinsoo'],['LastWhisper','Cung Xanh'],['Bloodthirster','Huyết Kiếm'],['HextechGunblade','Kiếm Súng Hextech'],
  ['ArchangelsStaff','Quyền Trượng Thiên Thần'],['BlueBuff','Bùa Xanh'],['Deathblade','Kiếm Tử Thần'],['MadredsBloodrazor','Diệt Khổng Lồ'],
  ['TitansResolve','Quyền Năng Khổng Lồ'],['WarmogsArmor','Giáp Máu Warmog'],['DragonsClaw','Vuốt Rồng'],['GargoyleStoneplate','Thú Tượng Thạch Giáp'],
  ['BrambleVest','Áo Choàng Gai'],['Redemption','Giáp Tâm Linh'],['SteraksGage','Móng Vuốt Sterak'],['IonicSpark','Nỏ Sét'],['NightHarvester','Trái Tim Kiên Định'],
  ['Crownguard','Vương Miện Hoàng Gia'],['ThiefsGloves','Găng Đạo Tặc'],['UnstableConcoction','Bàn Tay Công Lý'],
  ['BFSword','Kiếm B.F.'],['RecurveBow','Cung Gỗ'],['NeedlesslyLargeRod','Gậy Quá Khổ'],['TearOfTheGoddess','Nước Mắt Nữ Thần'],['ChainVest','Giáp Lưới'],
  ['NegatronCloak','Áo Choàng Bạc'],['GiantsBelt','Đai Khổng Lồ'],['SparringGloves','Găng Đấu Tập'],['Spatula','Siêu Xẻng']];
const raw = {
  items: [
    ...IT.map(([a, n]) => ({ apiName: 'TFT_Item_' + a, name: n, icon: `ASSETS/Maps/TFT/Icons/Items/Hexcore/TFT_Item_${a}.TFT_Set13.tex`, composition: [], desc: `Mô tả ${n}.`, effects: {} })),
    { apiName: 'TFT18_Item_BlossomEmblemItem', name: 'Ấn Hoa Linh', icon: 'ASSETS/Maps/TFT/Icons/Items/x.tex', composition: ['TFT_Item_Spatula', 'TFT_Item_NeedlesslyLargeRod'], desc: '', effects: {} },
  ],
  setData: [{
    number: 18, mutator: 'TFTSet18', name: 'Set18',
    champions: C.map(([k, cost, traits, name]) => ({
      apiName: `DA_18_${k}`, characterName: `TFT18_${k}`, name: name || k, cost, traits,
      squareIcon: `ASSETS/Characters/TFT18_${k}/TFT18_${k}_Square.tex`, tileIcon: `ASSETS/Characters/TFT18_${k}/TFT18_${k}_Square.tex`,
      stats: { hp: 500 + cost * 150, mana: 60, initialMana: 20, armor: 30 + cost * 5, magicResist: 30, attackSpeed: 0.7, range: cost % 2 ? 1 : 4, damage: 40 + cost * 10 },
      ability: { name: `Kỹ năng ${name || k}`, desc: `Gây @Damage@ sát thương lên mục tiêu.`, variables: [{ name: 'Damage', value: [0, 200 * cost, 300 * cost, 500 * cost] }] },
    })),
    traits: T.map(([k, n, lv]) => ({
      apiName: `DA_18_${k}`, name: n, icon: `ASSETS/UX/TraitIcons/Trait_Icon_18_${k}.tex`,
      desc: `Mô tả tộc hệ ${n}.<br><row>(@MinUnits@) hiệu ứng</row>`,
      effects: lv.map(([min, style]) => ({ minUnits: min, maxUnits: 25, style, variables: {} })),
    })),
  }],
};
fs.writeFileSync(new URL('./cdragon-fixture.json', import.meta.url), JSON.stringify(raw));
console.log('fixture ok');

