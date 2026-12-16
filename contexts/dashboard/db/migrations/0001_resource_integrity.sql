CREATE TABLE __integrity_sequences AS SELECT name,seq FROM sqlite_sequence WHERE name IN ('albums','posts','comments','photos','todos');
--> statement-breakpoint
CREATE TABLE `__new_albums` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`user_id` integer,
	`title` text,
	FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
INSERT INTO `__new_albums`("id", "user_id", "title") SELECT "id", "user_id", "title" FROM `albums`;
--> statement-breakpoint
DROP TABLE `albums`;
--> statement-breakpoint
ALTER TABLE `__new_albums` RENAME TO `albums`;
--> statement-breakpoint
CREATE TABLE `__new_posts` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`user_id` integer,
	`title` text,
	`body` text,
	FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
INSERT INTO `__new_posts`("id", "user_id", "title", "body") SELECT "id", "user_id", "title", "body" FROM `posts`;
--> statement-breakpoint
DROP TABLE `posts`;
--> statement-breakpoint
ALTER TABLE `__new_posts` RENAME TO `posts`;
--> statement-breakpoint
CREATE TABLE `__new_comments` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`post_id` integer,
	`name` text,
	`email` text,
	`body` text,
	FOREIGN KEY (`post_id`) REFERENCES `posts`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
INSERT INTO `__new_comments`("id", "post_id", "name", "email", "body") SELECT "id", "post_id", "name", "email", "body" FROM `comments`;
--> statement-breakpoint
DROP TABLE `comments`;
--> statement-breakpoint
ALTER TABLE `__new_comments` RENAME TO `comments`;
--> statement-breakpoint
CREATE TABLE `__new_photos` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`album_id` integer,
	`title` text,
	`url` text,
	`thumbnail_url` text,
	FOREIGN KEY (`album_id`) REFERENCES `albums`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
INSERT INTO `__new_photos`("id", "album_id", "title", "url", "thumbnail_url") SELECT "id", "album_id", "title", "url", "thumbnail_url" FROM `photos`;
--> statement-breakpoint
DROP TABLE `photos`;
--> statement-breakpoint
ALTER TABLE `__new_photos` RENAME TO `photos`;
--> statement-breakpoint
CREATE TABLE `__new_todos` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`user_id` integer,
	`title` text,
	`completed` integer DEFAULT false NOT NULL,
	FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
INSERT INTO `__new_todos`("id", "user_id", "title", "completed") SELECT "id", "user_id", "title", "completed" FROM `todos`;
--> statement-breakpoint
DROP TABLE `todos`;
--> statement-breakpoint
ALTER TABLE `__new_todos` RENAME TO `todos`;
--> statement-breakpoint
CREATE UNIQUE INDEX `users_username_unique` ON `users` (`username`);
--> statement-breakpoint
UPDATE sqlite_sequence SET seq=max(seq,coalesce((SELECT seq FROM __integrity_sequences WHERE name=sqlite_sequence.name),0)) WHERE name IN ('albums','posts','comments','photos','todos');
--> statement-breakpoint
INSERT INTO sqlite_sequence(name,seq) SELECT name,seq FROM __integrity_sequences WHERE name NOT IN (SELECT name FROM sqlite_sequence);
--> statement-breakpoint
DROP TABLE __integrity_sequences;
--> statement-breakpoint
CREATE TABLE __integrity_check (violations INTEGER CHECK (violations = 0));
--> statement-breakpoint
INSERT INTO __integrity_check SELECT count(*) FROM pragma_foreign_key_check;
--> statement-breakpoint
DROP TABLE __integrity_check;
