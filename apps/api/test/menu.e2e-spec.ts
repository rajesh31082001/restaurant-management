import { randomUUID } from 'node:crypto';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test, TestingModule } from '@nestjs/testing';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { AppModule } from '../src/app.module.js';
import { configureApp } from '../src/common/bootstrap/configure-app.js';
import { PasswordHasher } from '../src/common/security/password-hasher.service.js';
import { PrismaService } from '../src/database/prisma.service.js';
import {
  AllergenType,
  DietaryType,
  SpiceLevel,
} from '../src/generated/prisma/enums.js';
import { MenuService } from '../src/modules/menu/menu.service.js';

describe('Phase 4 Menu Management (e2e)', () => {
  let app: NestExpressApplication;
  let prisma: PrismaService;
  let menuService: MenuService;

  const runId = randomUUID().slice(0, 8);
  const createdUserIds: string[] = [];
  const createdRestaurantIds: string[] = [];

  let ownerAToken: string;
  let ownerBToken: string;
  let restaurantAId: string;
  let restaurantBId: string;
  let branchA1Id: string;
  let branchA2Id: string;
  let menuId: string;
  let categoryId: string;
  let publishedItemId: string;
  let draftItemId: string;

  beforeAll(async () => {
    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    })
      .overrideProvider(PasswordHasher)
      .useValue(
        new PasswordHasher({ memoryCost: 1024, timeCost: 1, parallelism: 1 }),
      )
      .compile();

    app = moduleFixture.createNestApplication<NestExpressApplication>();
    configureApp(app);
    await app.init();

    prisma = app.get(PrismaService);
    menuService = app.get(MenuService);
  });

  afterAll(async () => {
    if (createdRestaurantIds.length > 0) {
      await prisma.menuItem.deleteMany({
        where: { restaurantId: { in: createdRestaurantIds } },
      });
      await prisma.menuCategory.deleteMany({
        where: { restaurantId: { in: createdRestaurantIds } },
      });
      await prisma.menu.deleteMany({
        where: { restaurantId: { in: createdRestaurantIds } },
      });
      await prisma.branch.deleteMany({
        where: { restaurantId: { in: createdRestaurantIds } },
      });
      await prisma.membership.deleteMany({
        where: { restaurantId: { in: createdRestaurantIds } },
      });
      await prisma.restaurant.deleteMany({
        where: { id: { in: createdRestaurantIds } },
      });
    }
    if (createdUserIds.length > 0) {
      await prisma.auditLog.deleteMany({
        where: { actorUserId: { in: createdUserIds } },
      });
      await prisma.user.deleteMany({
        where: { id: { in: createdUserIds } },
      });
    }
    await app.close();
  });

  it('creates menus, categories, and items with variants, add-ons, images, allergens, and publishing', async () => {
    const regA = await request(app.getHttpServer())
      .post('/api/v1/auth/register-restaurant')
      .send({
        name: 'Menu Owner A',
        email: `p4-owner-a-${runId}@example.com`,
        password: 'OwnerAPassword#123',
        restaurantName: `Biryani Palace ${runId}`,
        branchName: 'Park Street',
        branchCode: 'KOL-PS',
      })
      .expect(201);

    ownerAToken = regA.body.tokens.accessToken;
    restaurantAId = regA.body.restaurant.id;
    branchA1Id = regA.body.branch.id;
    createdUserIds.push(regA.body.user.id);
    createdRestaurantIds.push(restaurantAId);

    const regB = await request(app.getHttpServer())
      .post('/api/v1/auth/register-restaurant')
      .send({
        name: 'Menu Owner B',
        email: `p4-owner-b-${runId}@example.com`,
        password: 'OwnerBPassword#123',
        restaurantName: `Other Kitchen ${runId}`,
      })
      .expect(201);

    ownerBToken = regB.body.tokens.accessToken;
    restaurantBId = regB.body.restaurant.id;
    createdUserIds.push(regB.body.user.id);
    createdRestaurantIds.push(restaurantBId);

    // Create second branch under Restaurant A
    const br2 = await request(app.getHttpServer())
      .post(`/api/v1/restaurants/${restaurantAId}/branches`)
      .set('Authorization', `Bearer ${ownerAToken}`)
      .send({ name: 'Salt Lake', code: 'KOL-SL' })
      .expect(201);
    branchA2Id = br2.body.id;

    // Create and publish menu
    const menuRes = await request(app.getHttpServer())
      .post(`/api/v1/restaurants/${restaurantAId}/menus`)
      .set('Authorization', `Bearer ${ownerAToken}`)
      .send({ name: 'All Day Menu', isDefault: true })
      .expect(201);
    menuId = menuRes.body.id;

    await request(app.getHttpServer())
      .patch(`/api/v1/restaurants/${restaurantAId}/menus/${menuId}/publish`)
      .set('Authorization', `Bearer ${ownerAToken}`)
      .send({ isPublished: true })
      .expect(200);

    // Create category
    const catRes = await request(app.getHttpServer())
      .post(`/api/v1/restaurants/${restaurantAId}/menu/categories`)
      .set('Authorization', `Bearer ${ownerAToken}`)
      .send({ name: 'Signature Biryanis', menuId, displayOrder: 1 })
      .expect(201);
    categoryId = catRes.body.id;

    // Create published dish with variants, addons, image, allergens
    const itemRes = await request(app.getHttpServer())
      .post(`/api/v1/restaurants/${restaurantAId}/menu/items`)
      .set('Authorization', `Bearer ${ownerAToken}`)
      .send({
        categoryId,
        name: 'Royal Mutton Biryani',
        description: 'Slow-cooked saffron basmati rice with tender mutton',
        basePrice: 420.5,
        dietaryType: DietaryType.NON_VEG,
        spiceLevel: SpiceLevel.MEDIUM,
        prepTimeMinutes: 25,
        isPublished: true,
        variants: [
          { name: 'Regular', price: 420.5, isDefault: true },
          { name: 'Jumbo', price: 650.0 },
        ],
        addons: [{ name: 'Burhani Raita', price: 50.0, maxQuantity: 4 }],
        images: [
          {
            url: 'https://cdn.example.com/mutton-biryani.jpg',
            altText: 'Royal Mutton Biryani',
            isPrimary: true,
          },
        ],
        allergens: [{ allergen: AllergenType.DAIRY, notes: 'Contains ghee' }],
      })
      .expect(201);

    publishedItemId = itemRes.body.id;
    expect(itemRes.body.basePrice).toBe('420.50');
    expect(itemRes.body.variants).toHaveLength(2);
    expect(itemRes.body.addons).toHaveLength(1);
    expect(itemRes.body.images).toHaveLength(1);
    expect(itemRes.body.allergens).toHaveLength(1);

    // Create an unpublished draft dish
    const draftRes = await request(app.getHttpServer())
      .post(`/api/v1/restaurants/${restaurantAId}/menu/items`)
      .set('Authorization', `Bearer ${ownerAToken}`)
      .send({
        categoryId,
        name: 'Secret Test Dish',
        basePrice: 199.0,
        isPublished: false,
      })
      .expect(201);
    draftItemId = draftRes.body.id;
  });

  it('supports branch-specific pricing, sold-out management, and filtered customer menu', async () => {
    // Override price on Branch 1, mark sold out on Branch 2
    await request(app.getHttpServer())
      .patch(
        `/api/v1/branches/${branchA1Id}/menu/items/${publishedItemId}/availability`,
      )
      .set('Authorization', `Bearer ${ownerAToken}`)
      .send({ priceOverride: 449.0, isAvailable: true, isSoldOut: false })
      .expect(200);

    await request(app.getHttpServer())
      .patch(
        `/api/v1/branches/${branchA2Id}/menu/items/${publishedItemId}/availability`,
      )
      .set('Authorization', `Bearer ${ownerAToken}`)
      .send({ isSoldOut: true })
      .expect(200);

    // Public menu for Branch 1 shows ONLY published & non-sold-out dish with overridden price
    const pub1 = await request(app.getHttpServer())
      .get(`/api/v1/branches/${branchA1Id}/menu/public`)
      .expect(200);

    expect(pub1.body.items).toHaveLength(1);
    expect(pub1.body.items[0].id).toBe(publishedItemId);
    expect(pub1.body.items[0].effectivePrice).toBe('449.00');
    expect(
      pub1.body.items.find((i: { id: string }) => i.id === draftItemId),
    ).toBeUndefined();

    // Public menu for Branch 2 hides sold-out dish by default
    const pub2 = await request(app.getHttpServer())
      .get(`/api/v1/branches/${branchA2Id}/menu/public`)
      .expect(200);
    expect(pub2.body.items).toHaveLength(0);

    // Orderability validator allows Branch 1 and rejects sold-out Branch 2 & draft item
    const validOrderPrices = await menuService.validateItemsForBranchOrder(
      restaurantAId,
      branchA1Id,
      [{ menuItemId: publishedItemId }],
    );
    expect(validOrderPrices[0].unitPrice.toFixed(2)).toBe('449.00');

    await expect(
      menuService.validateItemsForBranchOrder(restaurantAId, branchA2Id, [
        { menuItemId: publishedItemId },
      ]),
    ).rejects.toThrow(/sold out/i);

    await expect(
      menuService.validateItemsForBranchOrder(restaurantAId, branchA1Id, [
        { menuItemId: draftItemId },
      ]),
    ).rejects.toThrow(/not available/i);
  });

  it('blocks cross-tenant menu and branch availability modifications', async () => {
    await request(app.getHttpServer())
      .post(`/api/v1/restaurants/${restaurantAId}/menu/categories`)
      .set('Authorization', `Bearer ${ownerBToken}`)
      .send({ name: 'Hijack Category' })
      .expect(403);

    await request(app.getHttpServer())
      .patch(
        `/api/v1/branches/${branchA1Id}/menu/items/${publishedItemId}/availability`,
      )
      .set('Authorization', `Bearer ${ownerBToken}`)
      .send({ isSoldOut: true })
      .expect(403);

    // Owner B cannot attach Restaurant A's item to Restaurant B's branch
    await request(app.getHttpServer())
      .get(`/api/v1/restaurants/${restaurantBId}/menu/items/${publishedItemId}`)
      .set('Authorization', `Bearer ${ownerBToken}`)
      .expect(404);
  });

  it('populates multi-cuisine template idempotently and removes dishes & empty categories', async () => {
    const templateRes = await request(app.getHttpServer())
      .post(`/api/v1/restaurants/${restaurantAId}/menu/templates/multi-cuisine`)
      .set('Authorization', `Bearer ${ownerAToken}`)
      .send({})
      .expect(201);

    expect(templateRes.body.categoriesCreated).toBeGreaterThanOrEqual(5);
    expect(templateRes.body.itemsCreated).toBeGreaterThanOrEqual(15);

    // Re-applying is idempotent and does not duplicate dishes
    const repeatRes = await request(app.getHttpServer())
      .post(`/api/v1/restaurants/${restaurantAId}/menu/templates/multi-cuisine`)
      .set('Authorization', `Bearer ${ownerAToken}`)
      .send({})
      .expect(201);
    expect(repeatRes.body.itemsCreated).toBe(0);

    // Remove draft dish and verify it disappears from restaurant items list
    await request(app.getHttpServer())
      .delete(
        `/api/v1/restaurants/${restaurantAId}/menu/items/${draftItemId}`,
      )
      .set('Authorization', `Bearer ${ownerAToken}`)
      .expect(204);

    await request(app.getHttpServer())
      .get(`/api/v1/restaurants/${restaurantAId}/menu/items/${draftItemId}`)
      .set('Authorization', `Bearer ${ownerAToken}`)
      .expect(404);

    // Create & delete an empty category; deleting non-empty category is rejected
    await request(app.getHttpServer())
      .delete(
        `/api/v1/restaurants/${restaurantAId}/menu/categories/${categoryId}`,
      )
      .set('Authorization', `Bearer ${ownerAToken}`)
      .expect(400);

    const emptyCat = await request(app.getHttpServer())
      .post(`/api/v1/restaurants/${restaurantAId}/menu/categories`)
      .set('Authorization', `Bearer ${ownerAToken}`)
      .send({ name: 'Temp Category' })
      .expect(201);

    await request(app.getHttpServer())
      .delete(
        `/api/v1/restaurants/${restaurantAId}/menu/categories/${emptyCat.body.id}`,
      )
      .set('Authorization', `Bearer ${ownerAToken}`)
      .expect(204);
  });
});
