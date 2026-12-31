require "test_helper"

class SecretLinksTest < ActiveSupport::TestCase
  TOKEN = "Ab3".ljust(40, "x").freeze

  test "an error report leaves without the address that opens a client's page" do
    request = Struct.new(:url, :headers).new("https://terranova.test/balade/#{TOKEN}/terrain/grid?v=2", { "Referer" => "https://terranova.test/conversation/#{TOKEN}" })
    crumbs = Sentry::BreadcrumbBuffer.new(5)
    crumbs.record(Sentry::Breadcrumb.new(message: "GET /livrable/#{TOKEN}/documents/3/file", data: { path: "/balade/#{TOKEN}", params: { id: 3 } }))
    event = Struct.new(:request, :breadcrumbs).new(request, crumbs)

    SecretLinks.out_of(event)
    assert_equal "https://terranova.test/balade/…/terrain/grid?v=2", request.url
    assert_equal [ "GET /livrable/…/documents/3/file", { path: "/balade/…", params: { id: 3 } } ], [ crumbs.peek.message, crumbs.peek.data ]
    assert_not_includes [ request.url, request.headers, crumbs.peek.message, crumbs.peek.data ].to_s, TOKEN
  end

  test "an event without a request or a trail goes as it is" do
    event = Struct.new(:request, :breadcrumbs).new(nil, nil)
    assert_same event, SecretLinks.out_of(event)
  end
end
