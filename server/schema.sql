-- 서버가 시작할 때 실행합니다. 시각은 모두 UTC입니다.

-- 타임어택 랭킹
CREATE TABLE IF NOT EXISTS scores (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  name VARCHAR(12) NOT NULL,
  score SMALLINT UNSIGNED NOT NULL,
  created_at DATETIME(3) NOT NULL,
  INDEX by_score (score DESC, id)
) CHARACTER SET utf8mb4;

-- 서포터 전용 1회용 코드. 대소문자를 구분합니다.
CREATE TABLE IF NOT EXISTS redeem_codes (
  code VARCHAR(64) CHARACTER SET utf8mb4 COLLATE utf8mb4_bin NOT NULL PRIMARY KEY,
  name VARCHAR(12),
  redeemed_at DATETIME(3),
  INDEX by_redeemed (redeemed_at)
) CHARACTER SET utf8mb4;
