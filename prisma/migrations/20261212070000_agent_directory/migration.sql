CREATE TABLE "MlsDirectoryMember" (id text PRIMARY KEY, payload jsonb NOT NULL, search text NOT NULL, status text NOT NULL, brokerage text NOT NULL);
CREATE INDEX "MlsDirectoryMember_status" ON "MlsDirectoryMember" (status);
CREATE TABLE "MlsDirectoryOffice" (id text PRIMARY KEY, payload jsonb NOT NULL);
CREATE TABLE "MlsDirectorySync" (id text PRIMARY KEY, "checkedAt" timestamptz, "publishedAt" timestamptz, error text);
