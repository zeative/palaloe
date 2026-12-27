-- Models are now named with who runs them: "openai:gpt-…".
ALTER TABLE "CrmAiConfig" ALTER COLUMN "defaultModel" SET DEFAULT '';
UPDATE "CrmAiConfig" SET "defaultModel" = 'openai:' || "defaultModel" WHERE "defaultModel" <> '' AND position(':' in "defaultModel") = 0;
UPDATE "CrmAiAgent" SET "modelOverride" = 'openai:' || "modelOverride" WHERE "modelOverride" IS NOT NULL AND position(':' in "modelOverride") = 0;

-- CreateTable
CREATE TABLE "CrmAiProvider" (
    "id" TEXT NOT NULL,
    "encryptedKey" TEXT,
    "keyHint" TEXT,
    "baseUrl" TEXT,
    "models" JSONB NOT NULL DEFAULT '[]',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "CrmAiProvider_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Appearance" (
    "id" TEXT NOT NULL,
    "name" TEXT,
    "accent" TEXT NOT NULL DEFAULT '#f5be2e',
    "tone" TEXT NOT NULL DEFAULT 'paper',
    "corners" TEXT NOT NULL DEFAULT 'soft',
    "theme" TEXT NOT NULL DEFAULT 'light',
    "logo" BYTEA,
    "logoAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Appearance_pkey" PRIMARY KEY ("id")
);
