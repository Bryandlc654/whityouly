/**
 * Traducciones de comentarios, notificaciones y reportes.
 * Se fusionan con el diccionario base en `messages.ts`.
 */
export const commentsEs: Record<string, string> = {
  // Comentarios: acciones y etiquetas
  'comments.authorTag': 'Autor',
  'comments.reply': 'Responder',
  'comments.edit': 'Editar',
  'comments.delete': 'Eliminar',
  'comments.report': 'Reportar',
  'comments.helpful': 'Me ayudó',
  'comments.helpfulAria': 'Estoy contigo en este comentario',
  'comments.helpfulMarked': 'Marcado como «Me ayudó».',
  'comments.helpfulRemoved': 'Marca retirada.',
  'comments.viewReplies': 'Ver respuestas ({count})',
  'comments.hideReplies': 'Ocultar respuestas',
  'comments.deleted': 'Comentario eliminado',

  // Comentarios: estados y carga
  'comments.loading': 'Cargando comentarios…',
  'comments.empty': 'Todavía no hay comentarios. Puedes acompañar con tus palabras.',
  'comments.emptyFirst': 'Sé la primera persona en comentar.',
  'comments.emptyPaused': 'Todavía no hay comentarios en este relato.',
  'comments.loadMore': 'Ver más comentarios',
  'comments.paused': 'El autor pausó los comentarios. Los que ya existen siguen visibles.',
  'comments.pausedDraft': ' Tu borrador se conserva para cuando se reabran.',

  // Comentarios: redacción
  'comments.composePlaceholder': 'Comparte una palabra de apoyo o lo que sientas.',
  'comments.draftLoading': 'Cargando tu borrador…',
  'comments.placeholder': 'Acompaña con tus palabras…',
  'comments.writeAria': 'Escribe un comentario',
  'comments.replyPlaceholder': 'Escribe tu respuesta…',
  'comments.reportWhy': '¿Por qué lo reportas?',

  // Comentarios: confirmaciones y contexto
  'comments.deleteConfirm': '¿Eliminar este comentario y sus respuestas?',
  'comments.keep': 'Conservar',
  'comments.editing': 'Editando tu comentario',
  'comments.replyingTo': 'Respondiendo a {name}',
  'comments.cancelReplyAria': 'Cancelar respuesta',
  'comments.closeAria': 'Cerrar los comentarios',
  'comments.closeButtonAria': 'Cerrar comentarios',
  'comments.accompanimentTitle': 'Cómo prefiere que le acompañen',

  // Comentarios: avisos
  'comments.toast.published': 'Comentario publicado.',
  'comments.toast.edited': 'Comentario editado.',
  'comments.toast.deleted': 'Comentario eliminado.',
  'comments.toast.reported': 'Reporte enviado a revisión.',
  'comments.countOne': '{count} comentario',
  'comments.countMany': '{count} comentarios',

  // Motivos de reporte (compartidos entre panel y sección)
  'report.reason.SPAM': 'Spam',
  'report.reason.HARASSMENT': 'Acoso',
  'report.reason.OFFENSIVE': 'Ofensivo',
  'report.reason.SEXUAL': 'Contenido sexual',
  'report.reason.THREATS': 'Amenazas',
  'report.reason.IMPERSONATION': 'Suplantación',
  'report.reason.ILLEGAL': 'Ilegal',
  'report.reason.OTHER': 'Otro motivo',

  // Menú de notificaciones (campana)
  'notifMenu.someone': 'Alguien',
  'notifMenu.aStory': 'un relato',
  'notifMenu.andOneMore': ' y 1 persona más',
  'notifMenu.andMore': ' y {count} personas más',
  'notifMenu.commented': 'comentó',
  'notifMenu.commentedPlural': 'comentaron',
  'notifMenu.supported': 'acompañó',
  'notifMenu.supportedPlural': 'acompañaron',
  'notifMenu.follow': '{who} empezó a seguirte',
  'notifMenu.comment': '{who}{extra} {verb} en tu relato {story}',
  'notifMenu.commentReply': '{who} respondió a tu comentario en {story}',
  'notifMenu.companionStory': '{who}{extra} te {verb} en {story}',
  'notifMenu.companion': '{who}{extra} te {verb}',
  'notifMenu.storyUpdate': '{who} añadió una etapa a {story}',
  'notifMenu.moderation': 'El equipo de moderación revisó tu contenido',
  'notifMenu.system': 'Aviso de la plataforma',
  'notifMenu.default': 'Tienes una notificación nueva',
  'notifMenu.markRead': 'Marcar leídas',
  'notifMenu.viewMore': 'Ver más',

  // Aviso de invitación
  'join.title': 'Únete a Withyouly para acompañar este relato',
  'join.copy':
    'Puedes leer relatos compartidos sin cuenta. Para decir «Estoy contigo», comentar o seguir una historia, inicia sesión o crea tu cuenta con un seudónimo: nunca mostramos tu nombre real ni tu correo.',
  'join.createAccount': 'Crear cuenta',
  'join.signIn': 'Iniciar sesión',
};

export const commentsEn: Record<string, string> = {
  // Comments: actions and labels
  'comments.authorTag': 'Author',
  'comments.reply': 'Reply',
  'comments.edit': 'Edit',
  'comments.delete': 'Delete',
  'comments.report': 'Report',
  'comments.helpful': 'Helped me',
  'comments.helpfulAria': 'I am with you on this comment',
  'comments.helpfulMarked': 'Marked as “Helped me”.',
  'comments.helpfulRemoved': 'Mark removed.',
  'comments.viewReplies': 'View replies ({count})',
  'comments.hideReplies': 'Hide replies',
  'comments.deleted': 'Comment deleted',

  // Comments: states and loading
  'comments.loading': 'Loading comments…',
  'comments.empty': 'No comments yet. You can offer your words of support.',
  'comments.emptyFirst': 'Be the first to comment.',
  'comments.emptyPaused': 'No comments on this story yet.',
  'comments.loadMore': 'See more comments',
  'comments.paused': 'The author paused comments. Existing ones remain visible.',
  'comments.pausedDraft': ' Your draft is kept for when they reopen.',

  // Comments: composing
  'comments.composePlaceholder': 'Share a word of support or whatever you feel.',
  'comments.draftLoading': 'Loading your draft…',
  'comments.placeholder': 'Offer your words…',
  'comments.writeAria': 'Write a comment',
  'comments.replyPlaceholder': 'Write your reply…',
  'comments.reportWhy': 'Why are you reporting it?',

  // Comments: confirmations and context
  'comments.deleteConfirm': 'Delete this comment and its replies?',
  'comments.keep': 'Keep',
  'comments.editing': 'Editing your comment',
  'comments.replyingTo': 'Replying to {name}',
  'comments.cancelReplyAria': 'Cancel reply',
  'comments.closeAria': 'Close comments',
  'comments.closeButtonAria': 'Close comments',
  'comments.accompanimentTitle': 'How they prefer to be supported',

  // Comments: notices
  'comments.toast.published': 'Comment published.',
  'comments.toast.edited': 'Comment edited.',
  'comments.toast.deleted': 'Comment deleted.',
  'comments.toast.reported': 'Report sent for review.',
  'comments.countOne': '{count} comment',
  'comments.countMany': '{count} comments',

  // Report reasons (shared by panel and section)
  'report.reason.SPAM': 'Spam',
  'report.reason.HARASSMENT': 'Harassment',
  'report.reason.OFFENSIVE': 'Offensive',
  'report.reason.SEXUAL': 'Sexual content',
  'report.reason.THREATS': 'Threats',
  'report.reason.IMPERSONATION': 'Impersonation',
  'report.reason.ILLEGAL': 'Illegal',
  'report.reason.OTHER': 'Other reason',

  // Notifications menu (bell)
  'notifMenu.someone': 'Someone',
  'notifMenu.aStory': 'a story',
  'notifMenu.andOneMore': ' and 1 more person',
  'notifMenu.andMore': ' and {count} more people',
  'notifMenu.commented': 'commented',
  'notifMenu.commentedPlural': 'commented',
  'notifMenu.supported': 'supported',
  'notifMenu.supportedPlural': 'supported',
  'notifMenu.follow': '{who} started following you',
  'notifMenu.comment': '{who}{extra} {verb} on your story {story}',
  'notifMenu.commentReply': '{who} replied to your comment in {story}',
  'notifMenu.companionStory': '{who}{extra} {verb} you in {story}',
  'notifMenu.companion': '{who}{extra} {verb} you',
  'notifMenu.storyUpdate': '{who} added a new chapter to {story}',
  'notifMenu.moderation': 'The moderation team reviewed your content',
  'notifMenu.system': 'Platform notice',
  'notifMenu.default': 'You have a new notification',
  'notifMenu.markRead': 'Mark as read',
  'notifMenu.viewMore': 'See more',

  // Join prompt
  'join.title': 'Join Withyouly to support this story',
  'join.copy':
    'You can read shared stories without an account. To say “I’m with you”, comment or follow a story, sign in or create your account with a pseudonym: we never show your real name or email.',
  'join.createAccount': 'Create account',
  'join.signIn': 'Sign in',
};
