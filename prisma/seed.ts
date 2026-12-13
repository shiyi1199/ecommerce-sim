import { PrismaClient } from '@prisma/client';
import bcrypt from 'bcryptjs';

const prisma = new PrismaClient();

async function main() {
  console.log('🌱 开始初始化数据...');

  // 创建管理员
  const adminPassword = await bcrypt.hash('admin123', 10);
  await prisma.user.upsert({
    where: { username: 'admin' },
    update: {},
    create: {
      username: 'admin',
      password: adminPassword,
      nickname: '系统管理员',
      role: 'admin',
      balance: 0
    }
  });
  console.log('✅ 管理员账号创建成功: admin / admin123');

  // 创建测试买家
  const buyerPassword = await bcrypt.hash('buyer123', 10);
  await prisma.user.upsert({
    where: { username: 'buyer1' },
    update: {},
    create: {
      username: 'buyer1',
      password: buyerPassword,
      nickname: '测试买家',
      role: 'buyer',
      balance: 100000,
      phone: '13800138000'
    }
  });
  console.log('✅ 测试买家创建成功: buyer1 / buyer123');

  // 创建测试商家
  const merchantPassword = await bcrypt.hash('merchant123', 10);
  const merchant = await prisma.user.upsert({
    where: { username: 'merchant1' },
    update: {},
    create: {
      username: 'merchant1',
      password: merchantPassword,
      nickname: '测试商家',
      role: 'merchant',
      balance: 50000,
      phone: '13900139000'
    }
  });
  console.log('✅ 测试商家创建成功: merchant1 / merchant123');

  // 创建类目
  const categories = [
    { name: '服装', commissionRate: 0.05, sortOrder: 1 },
    { name: '数码', commissionRate: 0.03, sortOrder: 2 },
    { name: '食品', commissionRate: 0.08, sortOrder: 3 },
    { name: '美妆', commissionRate: 0.05, sortOrder: 4 },
    { name: '家居', commissionRate: 0.04, sortOrder: 5 },
    { name: '运动', commissionRate: 0.05, sortOrder: 6 }
  ];

  for (const cat of categories) {
    await prisma.category.upsert({
      where: { id: cat.name },
      update: {},
      create: {
        id: cat.name,
        name: cat.name,
        commissionRate: cat.commissionRate,
        sortOrder: cat.sortOrder
      }
    });
  }
  console.log('✅ 类目创建成功');

  // 创建店铺
  const shop = await prisma.shop.upsert({
    where: { ownerId: merchant.id },
    update: {},
    create: {
      ownerId: merchant.id,
      name: '测试旗舰店',
      category: '服装',
      description: '这是一个测试店铺',
      status: 'ACTIVE',
      deposit: 5000
    }
  });
  console.log('✅ 测试店铺创建成功');

  // 创建商品
  const products = [
    {
      title: '2024新款春季女装连衣裙',
      subtitle: '气质修身 显瘦百搭',
      categoryId: '服装',
      brand: '时尚女装',
      mainImages: ['https://via.placeholder.com/800x800?text=连衣裙1'],
      description: '优质面料，舒适透气，修身版型',
      skus: [
        { name: '红色/S', price: 199, costPrice: 80, stock: 100 },
        { name: '红色/M', price: 199, costPrice: 80, stock: 150 },
        { name: '蓝色/S', price: 199, costPrice: 80, stock: 80 },
        { name: '蓝色/M', price: 199, costPrice: 80, stock: 120 }
      ]
    },
    {
      title: '无线蓝牙耳机 降噪运动款',
      subtitle: '高清音质 超长续航',
      categoryId: '数码',
      brand: '数码精品',
      mainImages: ['https://via.placeholder.com/800x800?text=耳机1'],
      description: '主动降噪，蓝牙5.3，续航30小时',
      skus: [
        { name: '白色', price: 299, costPrice: 120, stock: 200 },
        { name: '黑色', price: 299, costPrice: 120, stock: 180 }
      ]
    },
    {
      title: '进口坚果礼盒 年货送礼',
      subtitle: '精选8种坚果 1000g',
      categoryId: '食品',
      brand: '美味坚果',
      mainImages: ['https://via.placeholder.com/800x800?text=坚果1'],
      description: '精选进口坚果，新鲜烘焙，送礼佳品',
      skus: [
        { name: '1000g礼盒装', price: 168, costPrice: 80, stock: 500 }
      ]
    }
  ];

  for (const prod of products) {
    const product = await prisma.product.create({
      data: {
        shopId: shop.id,
        title: prod.title,
        subtitle: prod.subtitle,
        categoryId: prod.categoryId,
        brand: prod.brand,
        mainImages: JSON.stringify(prod.mainImages),
        description: prod.description,
        status: 'ACTIVE'
      }
    });

    for (const sku of prod.skus) {
      await prisma.productSKU.create({
        data: {
          productId: product.id,
          name: sku.name,
          price: sku.price,
          costPrice: sku.costPrice,
          stock: sku.stock
        }
      });
    }
  }
  console.log('✅ 测试商品创建成功');

  console.log('🎉 数据初始化完成！');
  console.log('\n📋 测试账号：');
  console.log('   管理员: admin / admin123');
  console.log('   买家:   buyer1 / buyer123');
  console.log('   商家:   merchant1 / merchant123');
}

main()
  .catch((e) => {
    console.error('❌ 初始化失败:', e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });

