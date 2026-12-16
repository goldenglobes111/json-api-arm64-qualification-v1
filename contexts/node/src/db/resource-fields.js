'use strict';

const WRITE_COLS = {
  users: ['id', 'name', 'username', 'email', 'phone', 'website', 'address', 'company'],
  posts: ['id', 'userId', 'title', 'body'],
  comments: ['id', 'postId', 'name', 'email', 'body'],
  albums: ['id', 'userId', 'title'],
  photos: ['id', 'albumId', 'title', 'url', 'thumbnailUrl'],
  todos: ['id', 'userId', 'title', 'completed'],
};

module.exports = { WRITE_COLS };
