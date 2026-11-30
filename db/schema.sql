-- Online Music Store (OMS) - database schema (MySQL 8)
-- Run through `npm run db:setup`, or load by hand: mysql -u root -p oms < db/schema.sql

SET FOREIGN_KEY_CHECKS = 0;
DROP TABLE IF EXISTS reviews, playlist_songs, playlists, library, order_items, orders, wishlist_items, cart_items, songs, albums, users;
SET FOREIGN_KEY_CHECKS = 1;

CREATE TABLE users (
  id            INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  name          VARCHAR(80)  NOT NULL,
  email         VARCHAR(150) NOT NULL UNIQUE,
  password_hash VARCHAR(100) NOT NULL,              -- bcrypt hash (salt is part of the hash)
  role          ENUM('customer','admin') NOT NULL DEFAULT 'customer',
  created_at    TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE albums (
  id         INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  title      VARCHAR(150) NOT NULL,
  artist     VARCHAR(120) NOT NULL,
  genre      VARCHAR(40)  NOT NULL,
  price      DECIMAL(8,2) NOT NULL,
  cover_file VARCHAR(120) NULL,
  is_active  TINYINT(1)   NOT NULL DEFAULT 1,
  created_at TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE KEY uq_album (title, artist)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE songs (
  id           INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  title        VARCHAR(150) NOT NULL,
  artist       VARCHAR(120) NOT NULL,
  album_id     INT UNSIGNED NULL,
  genre        VARCHAR(40)  NOT NULL,
  price        DECIMAL(8,2) NOT NULL,
  audio_file   VARCHAR(120) NOT NULL,
  cover_file   VARCHAR(120) NULL,
  duration_sec INT UNSIGNED NOT NULL DEFAULT 0,
  is_active    TINYINT(1)   NOT NULL DEFAULT 1,
  created_at   TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE KEY uq_song (title, artist),
  KEY ix_song_genre (genre),
  CONSTRAINT fk_song_album FOREIGN KEY (album_id) REFERENCES albums(id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE cart_items (
  id        INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  user_id   INT UNSIGNED NOT NULL,
  item_type ENUM('song','album') NOT NULL,
  item_id   INT UNSIGNED NOT NULL,
  added_at  TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE KEY uq_cart (user_id, item_type, item_id),
  CONSTRAINT fk_cart_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE wishlist_items (
  id        INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  user_id   INT UNSIGNED NOT NULL,
  item_type ENUM('song','album') NOT NULL,
  item_id   INT UNSIGNED NOT NULL,
  added_at  TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE KEY uq_wishlist (user_id, item_type, item_id),
  CONSTRAINT fk_wish_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE orders (
  id             INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  order_no       VARCHAR(24) NULL UNIQUE,
  client_token   VARCHAR(64) NOT NULL,                -- stops a double click creating two orders
  user_id        INT UNSIGNED NOT NULL,
  subtotal       DECIMAL(10,2) NOT NULL,
  tax_percent    DECIMAL(5,2)  NOT NULL,
  tax            DECIMAL(10,2) NOT NULL,
  total          DECIMAL(10,2) NOT NULL,
  payment_method ENUM('card','upi','netbanking') NOT NULL,
  payment_ref    VARCHAR(40) NOT NULL,
  status         ENUM('Paid') NOT NULL DEFAULT 'Paid',
  created_at     TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE KEY uq_order_token (user_id, client_token),
  KEY ix_order_date (created_at),
  CONSTRAINT fk_order_user FOREIGN KEY (user_id) REFERENCES users(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE order_items (
  id        INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  order_id  INT UNSIGNED NOT NULL,
  item_type ENUM('song','album') NOT NULL,
  item_id   INT UNSIGNED NOT NULL,
  title     VARCHAR(150) NOT NULL,                    -- copied at purchase time, so invoices never change
  artist    VARCHAR(120) NOT NULL,
  price     DECIMAL(8,2) NOT NULL,
  KEY ix_oi_item (item_type, item_id),
  CONSTRAINT fk_oi_order FOREIGN KEY (order_id) REFERENCES orders(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE library (
  id         INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  user_id    INT UNSIGNED NOT NULL,
  song_id    INT UNSIGNED NOT NULL,
  order_id   INT UNSIGNED NOT NULL,
  acquired_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE KEY uq_library (user_id, song_id),
  CONSTRAINT fk_lib_user  FOREIGN KEY (user_id)  REFERENCES users(id)  ON DELETE CASCADE,
  CONSTRAINT fk_lib_song  FOREIGN KEY (song_id)  REFERENCES songs(id)  ON DELETE CASCADE,
  CONSTRAINT fk_lib_order FOREIGN KEY (order_id) REFERENCES orders(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE playlists (
  id         INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  user_id    INT UNSIGNED NOT NULL,
  name       VARCHAR(60) NOT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE KEY uq_playlist (user_id, name),
  CONSTRAINT fk_pl_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE playlist_songs (
  playlist_id INT UNSIGNED NOT NULL,
  song_id     INT UNSIGNED NOT NULL,
  position    INT UNSIGNED NOT NULL,
  PRIMARY KEY (playlist_id, song_id),
  CONSTRAINT fk_ps_pl   FOREIGN KEY (playlist_id) REFERENCES playlists(id) ON DELETE CASCADE,
  CONSTRAINT fk_ps_song FOREIGN KEY (song_id)     REFERENCES songs(id)     ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE reviews (
  id          INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  user_id     INT UNSIGNED NOT NULL,
  item_type   ENUM('song','album') NOT NULL,
  item_id     INT UNSIGNED NOT NULL,
  rating      TINYINT UNSIGNED NOT NULL,
  review_text VARCHAR(500) NULL,
  created_at  TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE KEY uq_review (user_id, item_type, item_id),
  KEY ix_review_item (item_type, item_id),
  CONSTRAINT fk_rev_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
