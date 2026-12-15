// Package service holds the business logic. Services know nothing about HTTP.
package service

// Kind says what sort of problem an Error is; the API maps it to a status code.
type Kind int

const (
	KindInvalid Kind = iota + 1
	KindUnauthorized
	KindNotFound
	KindConflict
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
)
