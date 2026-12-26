-- Account passwords may be retained until the user chooses to change them.
ALTER TABLE app_users ALTER COLUMN must_change_password SET DEFAULT false;
