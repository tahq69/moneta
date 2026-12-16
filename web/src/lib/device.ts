/** On the computer where Moneta runs, and not on a phone that opened it over the network. */
export const onThisPc = (hostname = window.location.hostname) => ['localhost', '127.0.0.1', '[::1]'].includes(hostname)
