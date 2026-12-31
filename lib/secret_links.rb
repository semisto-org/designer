# Addresses that open something to whoever holds them, without an account: a
# client's walk, their conversation, their file. They stay out of what error
# reports carry to Sentry. The browser does the same (lib/secretLinks.ts).
module SecretLinks
  PATHS = %r{(/(?:balade|conversation|livrable)/)[^/?\#\s"']+}

  module_function

  def hide(value)
    case value
    when String then value.gsub(PATHS, '\1…')
    when Hash then value.transform_values { hide(_1) }
    when Array then value.map { hide(_1) }
    else value
    end
  end

  # A Sentry event on its way out: the address asked for, and those read before it.
  def out_of(event)
    if (request = event.respond_to?(:request) && event.request)
      request.url = hide(request.url)
      request.headers = hide(request.headers) if request.headers
    end
    event.breadcrumbs&.each do |crumb|
      crumb.message = hide(crumb.message)
      crumb.data = hide(crumb.data)
    end
    event
  end
end
