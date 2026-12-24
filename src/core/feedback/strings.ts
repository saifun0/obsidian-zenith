/**
 * Translations for the feedback dialog, the five-day invitation, and the
 * reworked About page — kept side-by-side across all three shipped locales.
 */
export const FEEDBACK_STRINGS: {
    en: Record<string, string>;
    ru: Record<string, string>;
    zh: Record<string, string>;
} = {
    en: {
        'common.done': 'Done',
        'command.send-feedback': 'Send feedback',
        'debug.modals.desc.feedback':
            'Rate Zenith, share an idea or report a bug directly from Obsidian.',

        // About panel additions
        'settings.about.tagline': 'Tasks, calendar, journal and library in your vault. Everything is kept in Markdown notes.',
        'settings.about.byAuthor': 'Author: {author}',
        'settings.about.update': 'Update',
        'settings.about.install': 'Update to {version}',
        'settings.about.retry': 'Try again',
        'settings.notifications.quiet': 'quiet {from}–{to}',
        'settings.accent.theme': 'As in Obsidian',
        'settings.accent.violet': 'Violet',
        'settings.accent.blue': 'Blue',
        'settings.accent.green': 'Green',
        'settings.accent.amber': 'Amber',
        'settings.accent.red': 'Red',
        'settings.sample.add': 'Task',
        'settings.sample.first': 'Team meeting',
        'settings.sample.second': 'Article outline',
        'settings.sample.third': 'Pay the invoice',
        'settings.about.checkUpdates': 'Check',
        'settings.about.checkingUpdates': 'Checking',
        'settings.about.upToDate': 'Latest version',
        'settings.about.needsNewerApp': '{version} needs Obsidian {minApp}',
        'settings.about.updateUnreachable': 'No connection to GitHub',
        'settings.about.website': 'Website',
        'settings.about.feedback': 'Feedback',
        'settings.about.source': 'Source code',
        'settings.about.issues': 'Bugs and suggestions',
        'settings.about.modulesCount': '{active} of {total}',
        'settings.about.license': 'MIT license, Obsidian {minApp} or later',
        'settings.about.copyDiag': 'Copy system info',
        'settings.about.copiedDiag': 'Copied',

        // Feedback modal
        'feedback.title': 'Share your thoughts on Zenith',
        'feedback.lead':
            'What works well in your setup, what feels rough, or what you wish Zenith had? Every note goes straight to the author.',
        'feedback.send': 'Send feedback',
        'feedback.sending': 'Sending…',
        'feedback.rating.label': 'How do you like Zenith overall?',
        'feedback.rating.optional': 'Optional',
        'feedback.rating.1': 'Rough right now',
        'feedback.rating.2': 'Needs work',
        'feedback.rating.3': 'Pretty good',
        'feedback.rating.4': 'Really useful',
        'feedback.rating.5': 'Love it',
        'feedback.category.label': 'Topic',
        'feedback.category.general': 'General thoughts',
        'feedback.category.praise': 'What I like',
        'feedback.category.idea': 'Feature idea',
        'feedback.category.bug': 'Something broken',
        'feedback.message.label': 'Your message',
        'feedback.placeholder.general':
            'Which modules do you actually use, and how does Zenith feel day to day?',
        'feedback.placeholder.praise':
            'Which part of Zenith clicked for you or replaced another tool?',
        'feedback.placeholder.idea':
            'Describe the workflow or small detail you wish existed…',
        'feedback.placeholder.bug':
            'What happened, what did you expect, and where were you when it broke?',
        'feedback.contact.label': 'Where to reply (optional)',
        'feedback.contact.placeholder': 'Telegram @handle, email, or GitHub username',
        'feedback.diagnostics.label': 'Include version & active modules (no vault data)',
        'feedback.fallback.body':
            'Couldn’t reach saifun.space right now. Your text is safe — you can send it via GitHub Issues or copy it below.',
        'feedback.fallback.rateLimited':
            'Too many submissions in a row. Please wait a minute, or send via GitHub Issues / copy below.',
        'feedback.fallback.github': 'Open pre-filled GitHub Issue',
        'feedback.fallback.githubCopied':
            'Message was too long for a link — full text copied to clipboard so you can paste it into the issue.',
        'feedback.fallback.copy': 'Copy text',
        'feedback.fallback.copied': 'Feedback copied to clipboard',
        'feedback.fallback.copyFailed': 'Could not copy to clipboard',
        'feedback.githubHint': 'Prefer tracking a bug publicly?',
        'feedback.thanks.title': 'Thank you!',
        'feedback.thanks.body':
            'Your note has been sent. Feedback like yours directly shapes what gets refined and built next in Zenith.',

        // 5-day prompt notice
        'feedback.prompt.title': 'How is Zenith working out for you?',
        'feedback.prompt.body':
            'You’ve had Zenith around for a few days — tell what you like or what feels rough.',
        'feedback.prompt.open': 'Share feedback',
        'feedback.prompt.later': 'Later',
        'feedback.prompt.dismiss': 'Don’t ask',
    },

    ru: {
        'common.done': 'Готово',
        'command.send-feedback': 'Оставить отзыв о Zenith',
        'debug.modals.desc.feedback':
            'Оценка Zenith, идея или сообщение об ошибке прямо из Obsidian.',

        // Панель «О плагине»
        'settings.about.tagline': 'Задачи, календарь, дневник и библиотека в вашем хранилище. Данные хранятся в заметках Markdown.',
        'settings.about.byAuthor': 'Автор: {author}',
        'settings.about.update': 'Обновление',
        'settings.about.install': 'Обновить до {version}',
        'settings.about.retry': 'Повторить',
        'settings.notifications.quiet': 'тихо {from}–{to}',
        'settings.accent.theme': 'Как в Obsidian',
        'settings.accent.violet': 'Фиолетовый',
        'settings.accent.blue': 'Синий',
        'settings.accent.green': 'Зелёный',
        'settings.accent.amber': 'Янтарный',
        'settings.accent.red': 'Красный',
        'settings.sample.add': 'Задача',
        'settings.sample.first': 'Встреча с командой',
        'settings.sample.second': 'План статьи',
        'settings.sample.third': 'Оплатить счёт',
        'settings.about.checkUpdates': 'Проверить',
        'settings.about.checkingUpdates': 'Проверка',
        'settings.about.upToDate': 'Последняя версия',
        'settings.about.needsNewerApp': 'Для {version} нужен Obsidian {minApp}',
        'settings.about.updateUnreachable': 'Нет связи с GitHub',
        'settings.about.website': 'Сайт',
        'settings.about.feedback': 'Отзыв автору',
        'settings.about.source': 'Исходный код',
        'settings.about.issues': 'Ошибки и предложения',
        'settings.about.modulesCount': '{active} из {total}',
        'settings.about.license': 'Лицензия MIT, Obsidian {minApp} и новее',
        'settings.about.copyDiag': 'Скопировать сведения о системе',
        'settings.about.copiedDiag': 'Скопировано',

        // Окно обратной связи
        'feedback.title': 'Что вы думаете о Zenith?',
        'feedback.lead':
            'Расскажите, чем пользуетесь каждый день, что радует, а что мешает или чего не хватает. Сообщение уйдёт напрямую автору.',
        'feedback.send': 'Отправить отзыв',
        'feedback.sending': 'Отправка…',
        'feedback.rating.label': 'Как вам Zenith в целом?',
        'feedback.rating.optional': 'Необязательно',
        'feedback.rating.1': 'Пока тяжело пользоваться',
        'feedback.rating.2': 'Нужна доработка',
        'feedback.rating.3': 'Неплохо',
        'feedback.rating.4': 'Очень удобно',
        'feedback.rating.5': 'Отличный плагин!',
        'feedback.category.label': 'Тема',
        'feedback.category.general': 'Общее впечатление',
        'feedback.category.praise': 'Что нравится',
        'feedback.category.idea': 'Идея / доработка',
        'feedback.category.bug': 'Нашёл ошибку',
        'feedback.message.label': 'Ваше сообщение',
        'feedback.placeholder.general':
            'Какими модулями пользуетесь и как ощущается плагин в повседневной работе?',
        'feedback.placeholder.praise':
            'Что в Zenith оказалось самым удобным или заменило другие плагины?',
        'feedback.placeholder.idea':
            'Опишите сценарий или деталь, которой вам сейчас не хватает…',
        'feedback.placeholder.bug':
            'Что произошло, чего вы ожидали и в каком разделе это случилось?',
        'feedback.contact.label': 'Куда ответить (необязательно)',
        'feedback.contact.placeholder': 'Telegram @username, почта или ник на GitHub',
        'feedback.diagnostics.label': 'Приложить версию и список активных модулей (без личных данных)',
        'feedback.fallback.body':
            'Сейчас не удалось достучаться до saifun.space. Ваш текст сохранён — можно отправить его через GitHub Issues или скопировать.',
        'feedback.fallback.rateLimited':
            'Слишком много отправок подряд. Подождите минуту или отправьте через GitHub Issues / копирование ниже.',
        'feedback.fallback.github': 'Открыть готовый GitHub Issue',
        'feedback.fallback.githubCopied':
            'Сообщение слишком длинное для ссылки — полный текст скопирован в буфер, можно сразу вставить в Issue.',
        'feedback.fallback.copy': 'Скопировать текст',
        'feedback.fallback.copied': 'Текст отзыва скопирован',
        'feedback.fallback.copyFailed': 'Не удалось скопировать в буфер обмена',
        'feedback.githubHint': 'Удобнее вести обсуждение публично?',
        'feedback.thanks.title': 'Спасибо за отзыв!',
        'feedback.thanks.body':
            'Сообщение отправлено. Такие отзывы напрямую помогают решать, что полировать и добавлять в следующих обновлениях Zenith.',

        // Мягкое приглашение спустя 5 дней
        'feedback.prompt.title': 'Как вам Zenith в деле?',
        'feedback.prompt.body':
            'Вы пользуетесь плагином уже несколько дней — поделитесь, что нравится или чего не хватает.',
        'feedback.prompt.open': 'Оставить отзыв',
        'feedback.prompt.later': 'Позже',
        'feedback.prompt.dismiss': 'Не спрашивать',
    },

    zh: {
        'common.done': '完成',
        'command.send-feedback': '发送反馈',
        'debug.modals.desc.feedback': '直接在 Obsidian 中为 Zenith 评分、提出建议或反馈问题。',

        // 关于页面
        'settings.about.tagline': '仓库中的任务、日历、日记和书影库。数据保存在 Markdown 笔记中。',
        'settings.about.byAuthor': '作者：{author}',
        'settings.about.update': '更新',
        'settings.about.install': '更新到 {version}',
        'settings.about.retry': '重试',
        'settings.notifications.quiet': '免打扰 {from}–{to}',
        'settings.accent.theme': '跟随 Obsidian',
        'settings.accent.violet': '紫色',
        'settings.accent.blue': '蓝色',
        'settings.accent.green': '绿色',
        'settings.accent.amber': '琥珀色',
        'settings.accent.red': '红色',
        'settings.sample.add': '任务',
        'settings.sample.first': '团队会议',
        'settings.sample.second': '文章提纲',
        'settings.sample.third': '支付账单',
        'settings.about.checkUpdates': '检查',
        'settings.about.checkingUpdates': '正在检查',
        'settings.about.upToDate': '已是最新版本',
        'settings.about.needsNewerApp': '{version} 需要 Obsidian {minApp}',
        'settings.about.updateUnreachable': '无法连接 GitHub',
        'settings.about.website': '网站',
        'settings.about.feedback': '反馈',
        'settings.about.source': '源代码',
        'settings.about.issues': '问题与建议',
        'settings.about.modulesCount': '{active} / {total}',
        'settings.about.license': 'MIT 许可证，Obsidian {minApp} 或更高版本',
        'settings.about.copyDiag': '复制系统信息',
        'settings.about.copiedDiag': '已复制',

        // 反馈弹窗
        'feedback.title': '分享你对 Zenith 的看法',
        'feedback.lead':
            '哪些模块顺手、哪些地方别扭，或者希望增加什么功能？每条反馈都会直接发送给作者。',
        'feedback.send': '发送反馈',
        'feedback.sending': '发送中…',
        'feedback.rating.label': '你对 Zenith 的整体评价如何？',
        'feedback.rating.optional': '可选',
        'feedback.rating.1': '体验欠佳',
        'feedback.rating.2': '有待改进',
        'feedback.rating.3': '还不错',
        'feedback.rating.4': '非常实用',
        'feedback.rating.5': '非常喜欢！',
        'feedback.category.label': '类别',
        'feedback.category.general': '整体感受',
        'feedback.category.praise': '喜欢的地方',
        'feedback.category.idea': '功能建议',
        'feedback.category.bug': '问题反馈',
        'feedback.message.label': '反馈内容',
        'feedback.placeholder.general': '你平时主要使用哪些模块？日常体验如何？',
        'feedback.placeholder.praise': 'Zenith 的哪个部分最合你心意，或替代了其他工具？',
        'feedback.placeholder.idea': '描述你希望拥有的工作流或细节改进…',
        'feedback.placeholder.bug': '发生了什么、预期行为是什么，以及在哪里触发？',
        'feedback.contact.label': '联系方式（可选，便于回复）',
        'feedback.contact.placeholder': 'Telegram @用户名、邮箱或 GitHub 用户名',
        'feedback.diagnostics.label': '附带版本号与已启用模块列表（不含任何仓库数据）',
        'feedback.fallback.body':
            '暂时无法连接 saifun.space。你填写的内容已保留——可以通过 GitHub Issues 提交或复制文本。',
        'feedback.fallback.rateLimited':
            '当前提交过于频繁，请稍后再试，或通过下方 GitHub Issues / 复制文本发送。',
        'feedback.fallback.github': '打开预填的 GitHub Issue',
        'feedback.fallback.githubCopied':
            '内容过长无法全部放入链接——完整文本已复制到剪贴板，可直接粘贴到 Issue 中。',
        'feedback.fallback.copy': '复制文本',
        'feedback.fallback.copied': '反馈内容已复制到剪贴板',
        'feedback.fallback.copyFailed': '无法复制到剪贴板',
        'feedback.githubHint': '希望公开追踪问题？',
        'feedback.thanks.title': '感谢你的反馈！',
        'feedback.thanks.body': '你的留言已送达，这将直接帮助决定 Zenith 接下来的改进方向。',

        // 5 天后温和提示
        'feedback.prompt.title': 'Zenith 用起来怎么样？',
        'feedback.prompt.body': '你已经使用 Zenith 几天了——欢迎分享喜欢的地方或改进建议。',
        'feedback.prompt.open': '写点反馈',
        'feedback.prompt.later': '稍后',
        'feedback.prompt.dismiss': '不再询问',
    },
};
