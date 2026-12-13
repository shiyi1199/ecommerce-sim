import { PrismaClient } from '@prisma/client';
const prisma = new PrismaClient();
const BASE = { 服装: [14, 62], 食品: [34, 58], 美妆: [336, 50], 数码: [220, 62], 家居: [150, 40], 运动: [200, 55] };
function hsl(h, s, l) { return [`hsl(${h} ${s}% ${l}%)`, `hsl(${(h + 18) % 360} ${s}% ${Math.max(18, l - 26)}%)`]; }
function svgTile(text, cat, seed) {
  const [h0, s0] = BASE[cat] || [215, 40];
  const h = (h0 + ((seed % 5) - 2) * 3 + 360) % 360;
  const [c1, c2] = hsl(h, s0, 58 - (seed % 3) * 6);
  const s = `<svg xmlns="http://www.w3.org/2000/svg" width="600" height="600"><defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${c1}"/><stop offset="1" stop-color="${c2}"/></linearGradient></defs><rect width="600" height="600" fill="url(#g)"/><circle cx="${520 - (seed % 5) * 40}" cy="${80 + (seed % 4) * 50}" r="150" fill="#ffffff" fill-opacity="0.07"/><text x="300" y="330" font-family="PingFang SC,Microsoft YaHei,sans-serif" font-size="50" fill="#ffffff" fill-opacity="0.94" text-anchor="middle">${text}</text></svg>`;
  return 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(s);
}
const ps = await prisma.product.findMany({ include: { skus: true } });
let i = 0;
for (const p of ps) {
  i += 1;
  const label = p.title.replace(/^.*·/, '').slice(0, 9);
  await prisma.product.update({
    where: { id: p.id },
    data: {
      mainImages: JSON.stringify([svgTile(label, p.categoryId, i)]),
      detailImages: JSON.stringify([svgTile('详情 · ' + p.title.slice(-6), p.categoryId, i + 3)]),
    },
  });
}
const shops = await prisma.shop.findMany();
let j = 0;
for (const s of shops) {
  j += 1;
  await prisma.shop.update({ where: { id: s.id }, data: { logo: svgTile(s.name.slice(0, 4), s.category, j * 5) } });
}
console.log('刷新商品图', i, '张，店铺图', j, '张');
await prisma.$disconnect();