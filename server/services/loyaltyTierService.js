const config = require('../config/config');

/**
 * Determines the customer tier based on lifetime accumulated points.
 */
function calculateTier(lifetimePoints = 0) {
  const points = Math.max(0, parseInt(lifetimePoints, 10) || 0);
  const tiers = config.tiers;

  if (points >= tiers.PLATINUM.minPoints) {
    return {
      tierKey: 'PLATINUM',
      name: tiers.PLATINUM.name,
      multiplier: tiers.PLATINUM.multiplier,
      perks: tiers.PLATINUM.perks,
      nextTier: null,
      pointsToNextTier: 0,
      progressPercent: 100
    };
  }

  if (points >= tiers.GOLD.minPoints) {
    const range = tiers.PLATINUM.minPoints - tiers.GOLD.minPoints;
    const progress = points - tiers.GOLD.minPoints;
    return {
      tierKey: 'GOLD',
      name: tiers.GOLD.name,
      multiplier: tiers.GOLD.multiplier,
      perks: tiers.GOLD.perks,
      nextTier: tiers.PLATINUM.name,
      pointsToNextTier: tiers.PLATINUM.minPoints - points,
      progressPercent: Math.min(Math.round((progress / range) * 100), 99)
    };
  }

  if (points >= tiers.SILVER.minPoints) {
    const range = tiers.GOLD.minPoints - tiers.SILVER.minPoints;
    const progress = points - tiers.SILVER.minPoints;
    return {
      tierKey: 'SILVER',
      name: tiers.SILVER.name,
      multiplier: tiers.SILVER.multiplier,
      perks: tiers.SILVER.perks,
      nextTier: tiers.GOLD.name,
      pointsToNextTier: tiers.GOLD.minPoints - points,
      progressPercent: Math.min(Math.round((progress / range) * 100), 99)
    };
  }

  // Bronze Tier
  const range = tiers.SILVER.minPoints;
  return {
    tierKey: 'BRONZE',
    name: tiers.BRONZE.name,
    multiplier: tiers.BRONZE.multiplier,
    perks: tiers.BRONZE.perks,
    nextTier: tiers.SILVER.name,
    pointsToNextTier: tiers.SILVER.minPoints - points,
    progressPercent: Math.min(Math.round((points / range) * 100), 99)
  };
}

/**
 * Calculates final awarded points using base box points and tier multiplier.
 */
function calculatePointsAwarded(basePoints, tierKey = 'BRONZE') {
  const tierConfig = config.tiers[tierKey] || config.tiers.BRONZE;
  const multiplier = tierConfig.multiplier || 1.0;
  const totalAwarded = Math.round(basePoints * multiplier);
  const bonusPoints = totalAwarded - basePoints;

  return {
    basePoints,
    multiplier,
    bonusPoints,
    totalAwarded
  };
}

/**
 * Checks if a customer just advanced to a higher tier.
 */
function checkTierUpgrade(previousPoints, newPoints) {
  const oldTier = calculateTier(previousPoints);
  const newTier = calculateTier(newPoints);

  const tierHierarchy = ['BRONZE', 'SILVER', 'GOLD', 'PLATINUM'];
  const oldIndex = tierHierarchy.indexOf(oldTier.tierKey);
  const newIndex = tierHierarchy.indexOf(newTier.tierKey);

  const isUpgraded = newIndex > oldIndex;

  return {
    isUpgraded,
    oldTier: oldTier.tierKey,
    newTier: newTier.tierKey,
    newTierName: newTier.name,
    multiplier: newTier.multiplier,
    perks: newTier.perks
  };
}

/**
 * Returns all available loyalty tiers for display in portal.
 */
function getAllTiers() {
  return Object.keys(config.tiers).map((key) => ({
    key,
    ...config.tiers[key]
  }));
}

module.exports = {
  calculateTier,
  calculatePointsAwarded,
  checkTierUpgrade,
  getAllTiers
};
