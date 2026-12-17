-- Cron invokes the worker only when an eligible reminder needs processing.
select cron.schedule('classroom-lesson-reminder-dispatch','* * * * *','select private.dispatch_lesson_reminders();');
