-- CreateTable
CREATE TABLE "client_shortlists" (
    "id" TEXT NOT NULL,
    "slug" TEXT NOT NULL,
    "client_name" TEXT NOT NULL,
    "intro_note" TEXT NOT NULL DEFAULT '',
    "items" JSONB NOT NULL DEFAULT '[]',
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "client_shortlists_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "client_shortlists_slug_key" ON "client_shortlists"("slug");

-- CreateIndex
CREATE INDEX "client_shortlists_is_active_idx" ON "client_shortlists"("is_active");
