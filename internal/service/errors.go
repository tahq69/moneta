// Package service holds the business logic. Services know nothing about HTTP.
package service

// Kind says what sort of problem an Error is; the API maps it to a status code.
type Kind int

const (
	KindInvalid Kind = iota + 1
	KindUnauthorized
	KindNotFound
	KindConflict
	KindUnavailable // something outside the app did not work; trying later can help
	KindForbidden   // logged in, but this is not allowed from here
	KindTooMany     // too many tries; waiting helps
)

// Error is a problem to explain to the user. Key is a text in internal/i18n.
type Error struct {
	Kind Kind
	Key  string
}

func (e *Error) Error() string { return e.Key }

var (
	ErrLoginRequired        = &Error{KindUnauthorized, "error.login_required"}
	ErrWrongLogin           = &Error{KindUnauthorized, "error.wrong_login"}
	ErrNotFound             = &Error{KindNotFound, "error.not_found"}
	ErrAlreadySetUp         = &Error{KindConflict, "error.already_set_up"}
	ErrInvalidInput         = &Error{KindInvalid, "error.invalid_input"}
	ErrWrongCurrentPassword = &Error{KindInvalid, "error.wrong_current_password"}
	ErrPasswordTooShort     = &Error{KindInvalid, "error.password_too_short"}
	ErrPasswordTooLong      = &Error{KindInvalid, "error.password_too_long"}
	ErrUsernameRequired     = &Error{KindInvalid, "error.username_required"}
	ErrNameRequired         = &Error{KindInvalid, "error.name_required"}
	ErrUsernameTaken        = &Error{KindConflict, "error.username_taken"}
	ErrOwnLogin             = &Error{KindInvalid, "error.own_login"}
	ErrPersonHasAccounts    = &Error{KindConflict, "error.person_has_accounts"}
	ErrBankRequired         = &Error{KindInvalid, "error.bank_required"}
	ErrAccountNameTaken     = &Error{KindConflict, "error.account_name_taken"}
	ErrDateInvalid          = &Error{KindInvalid, "error.date_invalid"}
	ErrAccountHasPayments   = &Error{KindConflict, "error.account_has_payments"}
	ErrNotAStatement        = &Error{KindInvalid, "error.not_a_statement"}
	ErrFormatIncomplete     = &Error{KindInvalid, "error.format_incomplete"}
	ErrNothingToImport      = &Error{KindInvalid, "error.nothing_to_import"}
	ErrStatementIntoCash    = &Error{KindInvalid, "error.statement_into_cash"}
	ErrCategoryNameTaken    = &Error{KindConflict, "error.category_name_taken"}
	ErrTagNameTaken         = &Error{KindConflict, "error.tag_name_taken"}
	ErrCategoryHasChildren  = &Error{KindConflict, "error.category_has_children"}
	ErrCategoryInUse        = &Error{KindConflict, "error.category_in_use"}
	ErrNotCash              = &Error{KindInvalid, "error.not_cash"}
	ErrAmountRequired       = &Error{KindInvalid, "error.amount_required"}
	ErrDateInFuture         = &Error{KindInvalid, "error.date_in_future"}
	ErrDateBeforeStart      = &Error{KindInvalid, "error.date_before_start"}
	ErrRuleIncomplete       = &Error{KindInvalid, "error.rule_incomplete"}
	ErrAddedByMoneta        = &Error{KindConflict, "error.added_by_moneta"}
	ErrCountRow             = &Error{KindConflict, "error.count_row"}
	ErrTransferHasSide      = &Error{KindConflict, "error.transfer_has_side"}
	ErrUndoGone             = &Error{KindNotFound, "error.undo_gone"}
	ErrNotABackup           = &Error{KindInvalid, "error.not_a_backup"}
	ErrBackupTooNew         = &Error{KindInvalid, "error.backup_too_new"}
	ErrUpdateCheckFailed    = &Error{KindUnavailable, "error.update_check_failed"}
	ErrUpdateFailed         = &Error{KindUnavailable, "error.update_failed"}
	ErrUpdateRunning        = &Error{KindConflict, "error.update_running"}
	ErrNoUpdate             = &Error{KindConflict, "error.no_update"}
	ErrNotASchedule         = &Error{KindInvalid, "error.not_a_schedule"}
	ErrScheduleIncomplete   = &Error{KindInvalid, "error.schedule_incomplete"}
	ErrScheduleEmpty        = &Error{KindInvalid, "error.schedule_empty"}
	ErrNotDebtPayment       = &Error{KindConflict, "error.not_debt_payment"}
	ErrTooManyTries         = &Error{KindTooMany, "error.too_many_tries"}
	ErrOnlyOnPc             = &Error{KindForbidden, "error.only_on_pc"}
	ErrBackupFolder         = &Error{KindInvalid, "error.backup_folder"}
	ErrBackupFailed         = &Error{KindUnavailable, "error.backup_failed"}
	ErrPhoneFailed          = &Error{KindUnavailable, "error.phone_failed"}
	ErrComputerFailed       = &Error{KindUnavailable, "error.computer_failed"}
	ErrAccountConnected     = &Error{KindConflict, "error.account_connected"}
	ErrBankKey              = &Error{KindInvalid, "error.bank_key"}
	ErrNoBankKey            = &Error{KindConflict, "error.no_bank_key"}
	ErrBankLogin            = &Error{KindInvalid, "error.bank_login"}
	ErrBankNoAccounts       = &Error{KindConflict, "error.bank_no_accounts"}
	ErrBankEnded            = &Error{KindConflict, "error.bank_ended"}
	ErrBankLimit            = &Error{KindTooMany, "error.bank_limit"}
	ErrBankAddress          = &Error{KindConflict, "error.bank_address"}
	ErrBankFailed           = &Error{KindUnavailable, "error.bank_failed"}
	ErrAccountTaken         = &Error{KindConflict, "error.account_taken"}
)
