-- Deduplica seguidores existentes conservando la fila más antigua.
DELETE FROM "followers" f
USING "followers" keep
WHERE f."followingCharacterId" IS NOT NULL
  AND keep."followingCharacterId" = f."followingCharacterId"
  AND keep."followerId" = f."followerId"
  AND (
    keep."createdAt" < f."createdAt"
    OR (keep."createdAt" = f."createdAt" AND keep."id" < f."id")
  );

DELETE FROM "followers" f
USING "followers" keep
WHERE f."followingStoryId" IS NOT NULL
  AND keep."followingStoryId" = f."followingStoryId"
  AND keep."followerId" = f."followerId"
  AND (
    keep."createdAt" < f."createdAt"
    OR (keep."createdAt" = f."createdAt" AND keep."id" < f."id")
  );

-- Unicidad parcial: un personaje se sigue una vez y un relato se sigue una vez.
-- Los índices parciales no se representan en schema.prisma; viven en la base.
CREATE UNIQUE INDEX IF NOT EXISTS "followers_follower_character_key"
  ON "followers" ("followerId", "followingCharacterId")
  WHERE "followingCharacterId" IS NOT NULL;

CREATE UNIQUE INDEX IF NOT EXISTS "followers_follower_story_key"
  ON "followers" ("followerId", "followingStoryId")
  WHERE "followingStoryId" IS NOT NULL;
