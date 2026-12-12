export type GreetingLocale = 'en' | 'zh';

interface GreetingCopy {
  name: string;
  lines: readonly string[];
  subtitle: string;
  cards: readonly string[];
}

interface GreetingTheme {
  color: number;
  foil: string;
  ink: string;
  paper: string;
  en: GreetingCopy;
  zh: GreetingCopy;
}

export const greetingThemes: readonly GreetingTheme[] = [
  {
    color: 0xffca77, foil: '#e9c487', ink: '#143b32', paper: '#f1e2c3',
    en: {
      name: 'Warm Wishes',
      lines: ['May your Christmas be', 'filled with joy, happiness,', 'and warm holiday cheer.'],
      subtitle: 'A season of peace, love, and beautiful memories.',
      cards: ['Warm Wishes', 'Cozy Moments', 'Peace & Love', 'Holiday Cheer', 'A Winter Glow', 'Home for Christmas', 'Winter Stars', 'Season of Peace'],
    },
    zh: {
      name: '暖心祝愿', lines: ['愿你的圣诞节', '满载喜悦与幸福，', '洋溢温暖的节日欢欣。'],
      subtitle: '愿这个季节充满平安、爱与美好的回忆。',
      cards: ['暖心祝愿', '温馨时光', '平安与爱', '佳节欢愉', '冬日暖光', '圣诞归家', '冬夜星光', '岁岁平安'],
    },
  },
  {
    color: 0xffa995, foil: '#efcaaa', ink: '#4a282c', paper: '#f6ded0',
    en: {
      name: 'Love & Joy',
      lines: ['Wishing you love, laughter,', 'and magical memories', 'this Christmas.'],
      subtitle: 'May every moment sparkle with warmth and light.',
      cards: ['Love & Joy', 'Merry Christmas', 'Sweet Memories', 'Sparkle & Shine', 'Together Again', 'Winter Kisses', 'With Love', 'A Little Wonder'],
    },
    zh: {
      name: '爱与欢笑', lines: ['愿这个圣诞节', '带给你爱、欢笑', '与如梦似幻的美好回忆。'],
      subtitle: '愿每个瞬间都闪耀着温暖与光芒。',
      cards: ['爱与欢笑', '圣诞快乐', '甜蜜回忆', '璀璨时光', '温暖重逢', '冬日轻吻', '献上我的爱', '小小奇迹'],
    },
  },
  {
    color: 0xb4f6da, foil: '#dbe9ca', ink: '#1a3449', paper: '#e6edda',
    en: {
      name: 'Magic & Hope',
      lines: ['May the magic of Christmas', 'light your heart and', 'guide your dreams.'],
      subtitle: 'Let hope shine brightly through the season.',
      cards: ['Magic', 'Hope', 'New Dreams', 'Christmas Blessings', 'Follow the Star', 'Moonlit Winter', 'A Brighter Dawn', 'Winter Wonder'],
    },
    zh: {
      name: '魔法与希望', lines: ['愿圣诞的魔法', '照亮你的心，', '指引你走向梦想。'],
      subtitle: '愿希望在这个季节里熠熠生辉。',
      cards: ['圣诞魔法', '希望之光', '崭新梦想', '圣诞祝福', '循星而行', '月下冬夜', '崭新黎明', '冬日奇境'],
    },
  },
];
