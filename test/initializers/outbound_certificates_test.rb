require "test_helper"

# config/initializers/outbound_certificates.rb
class OutboundCertificatesTest < ActiveSupport::TestCase
  test "every Faraday connection completes the chains with our intermediates" do
    store = Faraday.default_connection_options.ssl.cert_store

    assert_instance_of OpenSSL::X509::Store, store
    assert_same store, Faraday.new.ssl.cert_store
    assert_same store, Providers::GeoHttp.connection(timeout: 8).ssl.cert_store
    assert Providers::GeoHttp.connection(timeout: 8).ssl.verify?
  end

  test "the kept certificates are intermediates, never roots" do
    files = Rails.root.glob("config/certificates/*.pem")
    assert_not_empty files

    files.each do |file|
      certificate = OpenSSL::X509::Certificate.new(file.read)
      assert_not_equal certificate.issuer, certificate.subject, "#{file.basename} is a root"
    end
  end
end
