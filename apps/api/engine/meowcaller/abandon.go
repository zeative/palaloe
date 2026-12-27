package meowcaller

// Abandon ends the call on this side without telling anyone: other linked
// devices keep ringing, and nothing is sent over a connection that is gone.
func (c *Call) Abandon() { c.eng.finishCall(c.id, "abandoned") }
