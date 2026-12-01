-- Motivo del cierre de una sesión. Las filas ya revocadas se quedan con NULL a
-- propósito: sin motivo conocido no se les concede la ventana de gracia del
-- refresh, que es el comportamiento seguro.
CREATE TYPE "SessionRevocationReason" AS ENUM ('ROTATED', 'LOGOUT', 'REVOKED', 'SECURITY');

ALTER TABLE "sessions" ADD COLUMN "revokedReason" "SessionRevocationReason";
