const {
  calculateTier,
  calculatePointsAwarded,
  checkTierUpgrade,
  getAllTiers
} = require('../server/services/loyaltyTierService');

describe('Loyalty Tier Gamification Service', () => {
  test('calculateTier accurately assigns tiers by lifetime points', () => {
    // Bronze: 0 - 499
    const bronze = calculateTier(250);
    expect(bronze.tierKey).toBe('BRONZE');
    expect(bronze.multiplier).toBe(1.0);
    expect(bronze.nextTier).toBe('Silver');
    expect(bronze.pointsToNextTier).toBe(250);

    // Silver: 500 - 1499
    const silver = calculateTier(500);
    expect(silver.tierKey).toBe('SILVER');
    expect(silver.multiplier).toBe(1.1);
    expect(silver.nextTier).toBe('Gold');
    expect(silver.pointsToNextTier).toBe(1000);

    // Gold: 1500 - 3999
    const gold = calculateTier(1600);
    expect(gold.tierKey).toBe('GOLD');
    expect(gold.multiplier).toBe(1.25);
    expect(gold.nextTier).toBe('Platinum');

    // Platinum: 4000+
    const plat = calculateTier(4500);
    expect(plat.tierKey).toBe('PLATINUM');
    expect(plat.multiplier).toBe(1.5);
    expect(plat.nextTier).toBeNull();
    expect(plat.progressPercent).toBe(100);
  });

  test('calculatePointsAwarded applies tier multiplier bonuses', () => {
    // Bronze: 100 base * 1.0 = 100
    const resBronze = calculatePointsAwarded(100, 'BRONZE');
    expect(resBronze.totalAwarded).toBe(100);
    expect(resBronze.bonusPoints).toBe(0);

    // Silver: 100 base * 1.1 = 110
    const resSilver = calculatePointsAwarded(100, 'SILVER');
    expect(resSilver.totalAwarded).toBe(110);
    expect(resSilver.bonusPoints).toBe(10);

    // Gold: 150 base * 1.25 = 188
    const resGold = calculatePointsAwarded(150, 'GOLD');
    expect(resGold.totalAwarded).toBe(188);
    expect(resGold.bonusPoints).toBe(38);

    // Platinum: 200 base * 1.5 = 300
    const resPlat = calculatePointsAwarded(200, 'PLATINUM');
    expect(resPlat.totalAwarded).toBe(300);
    expect(resPlat.bonusPoints).toBe(100);
  });

  test('checkTierUpgrade detects when a customer crosses tier thresholds', () => {
    // 400 -> 600 crosses Bronze into Silver
    const up1 = checkTierUpgrade(400, 600);
    expect(up1.isUpgraded).toBe(true);
    expect(up1.oldTier).toBe('BRONZE');
    expect(up1.newTier).toBe('SILVER');

    // 1400 -> 1600 crosses Silver into Gold
    const up2 = checkTierUpgrade(1400, 1600);
    expect(up2.isUpgraded).toBe(true);
    expect(up2.oldTier).toBe('SILVER');
    expect(up2.newTier).toBe('GOLD');

    // 600 -> 800 stays within Silver
    const noUp = checkTierUpgrade(600, 800);
    expect(noUp.isUpgraded).toBe(false);
  });

  test('getAllTiers returns all 4 tiers with metadata', () => {
    const tiers = getAllTiers();
    expect(tiers.length).toBe(4);
    expect(tiers.map((t) => t.key)).toEqual(['BRONZE', 'SILVER', 'GOLD', 'PLATINUM']);
  });
});
