require "test_helper"
require_relative "../test_helpers/pdf_test_helper"

class DocumentsRakeTest < ActiveSupport::TestCase
  include PdfTestHelper

  setup do
    Rails.application.load_tasks unless Rake::Task.task_defined?("documents:release_compressions")
    @saved = ENV.to_h.slice("IDS", "CONFIRM")
    @map = maps(:ahinvaux)
  end

  teardown do
    %w[IDS CONFIRM].each { ENV.delete(_1) }
    @saved.each { ENV[_1] = _2 }
  end

  def pending_document
    doc = @map.documents.new(uploaded_by: users(:michael))
    doc.file.attach(io: StringIO.new(heavy_pdf(side: 100)), filename: "plan.pdf", content_type: "application/pdf")
    doc.save!
    doc.update_columns(compression: "pending")
    doc
  end

  def run_task(**env)
    env.each { ENV[_1.to_s] = _2 }
    Rake::Task["documents:release_compressions"].reenable
    capture_io { Rake::Task["documents:release_compressions"].invoke }.first
  end

  test "a dry run lists the named documents and changes nothing, CONFIRM releases them" do
    stuck = pending_document
    other = pending_document
    out = run_task(IDS: "#{stuck.id},999999")
    assert_match(/dry run/, out)
    assert_match(/##{stuck.id} map #{@map.id}/, out)
    assert_match(/#999999: not pending/, out)
    assert_equal "pending", stuck.reload.compression

    run_task(IDS: stuck.id.to_s, CONFIRM: "oui-debloquer")
    assert_equal "unchanged", stuck.reload.compression
    assert_equal "pending", other.reload.compression, "only the named ones, when IDS is given"
  end

  test "without IDS, only compressions lost for an hour are released" do
    old = pending_document.tap { _1.update_columns(updated_at: 2.hours.ago) }
    recent = pending_document
    run_task(CONFIRM: "oui-debloquer")
    assert_equal "unchanged", old.reload.compression
    assert_equal "pending", recent.reload.compression
  end
end
