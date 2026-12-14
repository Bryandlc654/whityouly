-- Paleta de acento sincronizada con la cuenta (claro/oscuro se guarda en theme).
ALTER TABLE "user_preferences" ADD COLUMN "palette" TEXT NOT NULL DEFAULT 'violet';
