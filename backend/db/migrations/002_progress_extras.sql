-- XP, streak, achievements, backgrounds, key heatmap, client stats
ALTER TABLE Users
    ADD COLUMN PlayerXp INT NOT NULL DEFAULT 0 AFTER RecentSessionsJson,
    ADD COLUMN StreakJson LONGTEXT NULL AFTER PlayerXp,
    ADD COLUMN AchievementsJson LONGTEXT NULL AFTER StreakJson,
    ADD COLUMN BackgroundsJson LONGTEXT NULL AFTER AchievementsJson,
    ADD COLUMN KeyErrorsJson LONGTEXT NULL AFTER BackgroundsJson,
    ADD COLUMN ClientStatsJson LONGTEXT NULL AFTER KeyErrorsJson;
