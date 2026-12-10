const express = require('express');

module.exports = function(options) {
  const query = options.query;
  const userTable = options.userTable;
  const router = express.Router();

  const postSql = `SELECT b.idx, b.userid, b.title,
    b.content, b.hit, b.reg_date, u.name
    FROM board b JOIN ${userTable} u
    ON b.userid = u.userid`;

  const invalid = '제목은 1~256자, 본문은 1~12,000자로 입력해 주세요.';

  function missing(res) {
    return res.status(404).render('error', {
      title: '게시글을 찾을 수 없습니다',
      message: '게시판에서 글을 다시 선택해 주세요.'
    });
  }

  function forbidden(res) {
    return res.status(403).render('error', {
      title: '작성자만 사용할 수 있습니다',
      message: '이 글을 작성한 계정으로 로그인해 주세요.'
    });
  }

  function fields(body) {
    let title = '';
    let content = '';

    if (typeof body.title === 'string') {
      title = body.title.trim();
    }

    if (typeof body.content === 'string') {
      content = body.content.trim();
    }

    return {
      title: title,
      content: content
    };
  }

  function valid(post) {
    if (post.title.length === 0 || post.title.length > 256) {
      return false;
    }

    if (post.content.length === 0 || post.content.length > 12000) {
      return false;
    }

    return true;
  }

  router.use(function(req, res, next) {
    if (!req.session.user) {
      return res.redirect(303, '/users/login');
    }

    res.set('Cache-Control', 'no-store');

    let page = 1;

    if (typeof req.query.page === 'string' &&
        /^[1-9]\d{0,6}$/.test(req.query.page)) {
      page = Number(req.query.page);
    }

    res.locals.page = page;
    res.locals.mine = req.query.mine === '1';
    res.locals.listQuery = '?page=' + page;

    if (res.locals.mine) {
      res.locals.listQuery += '&mine=1';
    }

    next();
  });

  router.param('id', function(req, res, next, value) {
    if (!/^[1-9]\d{0,9}$/.test(value) ||
        Number(value) > 2147483647) {
      return missing(res);
    }

    next();
  });

  router.get('/', async function(req, res) {
    const page = res.locals.page;
    const mine = res.locals.mine;
    const offset = (page - 1) * 20;

    let where = '';
    let params = [offset];

    if (mine) {
      where = ' WHERE b.userid = ?';
      params = [req.session.user.userid, offset];
    }

    const sql = postSql + where +
      ' ORDER BY b.idx DESC LIMIT 21 OFFSET ?';

    const result = await query(sql, params);
    const rows = result.rows;

    const postWritten = req.session.postWritten === true;

    if (postWritten) {
      delete req.session.postWritten;
    }

    res.render('list', {
      title: '게시판',
      posts: rows.slice(0, 20),
      hasNext: rows.length > 20,
      postWritten: postWritten
    });
  });

  router.get('/write', function(req, res) {
    res.render('write', {
      title: '글쓰기',
      target: '/board/write',
      post: {},
      error: ''
    });
  });

  router.post('/write', async function(req, res) {
    const post = fields(req.body);

    if (!valid(post)) {
      return res.status(400).render('write', {
        title: '글쓰기',
        target: '/board/write',
        post: post,
        error: invalid
      });
    }

    let ip = req.ip || '0.0.0.0';
    ip = ip.slice(0, 45);

    try {
      const sql = `INSERT INTO board
        (userid, title, content, reg_ip)
        VALUES (?, ?, ?, ?)`;

      await query(sql, [
        req.session.user.userid,
        post.title,
        post.content,
        ip
      ]);
    } catch (error) {
      console.error(error);

      return res.status(500).render('write', {
        title: '글쓰기',
        target: '/board/write',
        post: post,
        error: '게시글을 등록하지 못했습니다. 잠시 후 다시 시도해 주세요.'
      });
    }

    req.session.postWritten = true;
    res.redirect(303, '/board');
  });

  router.get('/:id', async function(req, res) {
    const id = req.params.id;
    const userid = req.session.user.userid;

    if (req.method === 'GET') {
      const updateSql = `UPDATE board
        SET hit = hit + 1
        WHERE idx = ? AND userid <> ?`;

      await query(updateSql, [id, userid]);
    }

    const sql = postSql + ' WHERE b.idx = ?';
    const result = await query(sql, [id]);
    const post = result.rows[0];

    if (!post) {
      return missing(res);
    }

    res.render('detail', {
      title: post.title,
      post: post
    });
  });

  async function owner(req, res, next) {
    const sql = postSql + ' WHERE b.idx = ?';
    const result = await query(sql, [req.params.id]);
    const post = result.rows[0];

    if (!post) {
      return missing(res);
    }

    if (post.userid !== req.session.user.userid) {
      return forbidden(res);
    }

    res.locals.post = post;
    next();
  }

  router.get('/:id/edit', owner, function(req, res) {
    res.render('write', {
      title: '글 수정',
      target: '/board/' + req.params.id + '/edit',
      post: res.locals.post,
      error: ''
    });
  });

  router.post('/:id/edit', owner, async function(req, res) {
    const id = req.params.id;
    const post = fields(req.body);

    if (!valid(post)) {
      return res.status(400).render('write', {
        title: '글 수정',
        target: '/board/' + id + '/edit',
        post: post,
        error: invalid
      });
    }

    const sql = `UPDATE board
      SET title = ?, content = ?
      WHERE idx = ? AND userid = ?`;

    const result = await query(sql, [
      post.title,
      post.content,
      id,
      req.session.user.userid
    ]);

    if (!result.changes) {
      const checkSql = `SELECT idx FROM board
        WHERE idx = ? AND userid = ?`;

      const check = await query(checkSql, [
        id,
        req.session.user.userid
      ]);

      if (check.rows.length === 0) {
        return missing(res);
      }
    }

    res.redirect(303, '/board');
  });

  router.post('/:id/delete', owner, async function(req, res) {
    const sql = `DELETE FROM board
      WHERE idx = ? AND userid = ?`;

    const result = await query(sql, [
      req.params.id,
      req.session.user.userid
    ]);

    if (!result.changes) {
      return missing(res);
    }

    res.redirect(303, '/board');
  });

  return router;
};