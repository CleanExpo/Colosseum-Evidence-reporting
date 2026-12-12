-- UNI-3904: the server issues new job, record and finding numbers. Each counter only goes up.
ALTER TABLE "Organisation" ADD COLUMN "jobSeq" BIGINT NOT NULL DEFAULT 0,
ADD COLUMN "recordSeq" BIGINT NOT NULL DEFAULT 0,
ADD COLUMN "findingSeq" BIGINT NOT NULL DEFAULT 0;
