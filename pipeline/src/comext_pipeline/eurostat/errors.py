"""Errors raised by the Eurostat client."""


class EurostatError(Exception):
    """Base class for every Eurostat client error."""


class EurostatUnavailable(EurostatError):
    """Eurostat could not be reached, or did not finish the request in time. Try again later."""


class EurostatCancelled(EurostatError):
    """The client was told to stop while a request was waiting."""


class EurostatRequestError(EurostatError):
    """Eurostat rejected the request. Repeating it unchanged will not help."""


class EurostatSchemaError(EurostatError):
    """The answer does not have the structure recorded in docs/DATA_CONTRACT.md."""
